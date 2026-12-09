import { recordDiagnostic } from "../diagnostics.js";
import { markSnapshotDirty } from "./cache.js";
import { stripUrlMarker, runCli } from "./run.js";
import { failureLine, locks, recordLastAction } from "./shared.js";
import { taskFinished, taskOutput, taskStarted } from "./tasks.js";

// Runs one CLI command and streams its output as server-sent events.
// The command is not tied to the request: if the page reloads or closes, the command
// keeps running to the end (a restore cut off after its DROP DATABASE would leave the
// site without data), the lock stays until it ends, and its output and result stay
// available to a reloaded page through tasks.js. `signal` is accepted for the callers'
// signature but no longer stops the command.
// doneMeta.onClose(), when given, runs once the command has ended.
export function streamLockedCli(args, lockKey, signal, doneMeta) {
	if (locks.has("bulk") || (lockKey === "bulk" && locks.size > 0) || locks.has(lockKey)) {
		const message = `An action is already running for ${doneMeta.target}`;
		recordDiagnostic({
			source: "webui",
			action: doneMeta.action,
			target: doneMeta.target,
			message,
		});
		return {
			error: {
				status: 409,
				body: { ok: false, error: message },
			},
		};
	}

	locks.add(lockKey);
	taskStarted(lockKey, { ...doneMeta, started: Date.now() });

	const encoder = new TextEncoder();
	let closed = false;

	const stream = new ReadableStream({
		start(controller) {
			const send = (payload) => {
				if (closed) return;
				controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
			};

			runCli(args, {
				onChunk: (text) => {
					taskOutput(lockKey, text);
					send({ type: "log", text });
				},
				timeoutMs: doneMeta.timeoutMs,
			})
				.then((result) => {
					const log = stripUrlMarker(`${result.stdout}\n${result.stderr}`).trim();
					const failed = result.code !== 0;
					const line = failureLine(log, `Failed to ${doneMeta.action} ${doneMeta.target}`);
					taskFinished(lockKey, { ok: !failed, log, error: failed ? line : "" });
					if (failed) {
						recordDiagnostic({
							source: "webui",
							action: doneMeta.action,
							target: doneMeta.target,
							message: line,
							detail: log,
						});
					}
					send({
						type: "done",
						ok: !failed,
						...doneMeta,
						error: failed ? line : "",
						log,
					});
					if (doneMeta.domain) {
						const label = doneMeta.service
							? `${doneMeta.action} ${doneMeta.service}`
							: doneMeta.action;
						recordLastAction(doneMeta.domain, label, !failed, failed ? line : "");
					}
				})
				.catch((error) => {
					const message = error.message || `Failed to ${doneMeta.action} ${doneMeta.target}`;
					taskFinished(lockKey, { ok: false, error: message });
					recordDiagnostic({
						source: "webui",
						action: doneMeta.action,
						target: doneMeta.target,
						message,
					});
					if (doneMeta.domain) {
						recordLastAction(doneMeta.domain, doneMeta.action, false, message);
					}
					send({
						type: "done",
						ok: false,
						...doneMeta,
						error: message,
						log: "",
					});
				})
				.finally(() => {
					locks.delete(lockKey);
					markSnapshotDirty();
					// Clean-up after the command, done or not (an import removes its upload).
					try {
						doneMeta.onClose?.();
					} catch {
						// nothing to report: the command's own result is what counts
					}
					if (!closed) {
						closed = true;
						controller.close();
					}
				});
		},
		// The page went away. Stop sending; the command and its lock carry on until it ends.
		cancel() {
			closed = true;
		},
	});

	return { stream };
}
