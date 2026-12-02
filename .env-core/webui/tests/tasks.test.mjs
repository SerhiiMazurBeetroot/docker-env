import assert from "node:assert/strict";
import test from "node:test";
import {
	FINISHED_PER_DOMAIN,
	TASK_LOG_MAX,
	cleanTaskId,
	domainTasks,
	resetTasks,
	taskFinished,
	taskOutput,
	taskStarted,
} from "../lib/cli/tasks.js";

test("cleanTaskId keeps digit ids only", () => {
	assert.equal(cleanTaskId(1796188736401), "1796188736401");
	assert.equal(cleanTaskId("42"), "42");
	assert.equal(cleanTaskId("42; rm -rf /"), "");
	assert.equal(cleanTaskId(""), "");
	assert.equal(cleanTaskId(undefined), "");
	assert.equal(cleanTaskId("1".repeat(17)), "");
});

test("a running task collects its output, then moves to the finished list", () => {
	resetTasks();
	taskStarted("domain:blog", { domain: "blog", action: "db restore", taskId: 7, started: 100 });
	taskOutput("domain:blog", "Restoring...\n");
	taskOutput("domain:blog", "DB found\n");

	let [task] = domainTasks("blog");
	assert.equal(task.state, "running");
	assert.equal(task.taskId, "7");
	assert.equal(task.log, "Restoring...\nDB found\n");

	taskFinished("domain:blog", { ok: true, log: "full log" });
	[task] = domainTasks("blog");
	assert.equal(task.state, "ok");
	assert.equal(task.log, "full log", "the final log replaces the streamed one");
	assert.ok(task.ended >= task.started);
	assert.deepEqual(domainTasks("other"), []);
});

test("a failed task keeps its error; output without a final log is kept", () => {
	resetTasks();
	taskStarted("domain:blog", { domain: "blog", action: "db restore", taskId: 8 });
	taskOutput("domain:blog", "partial\n");
	taskFinished("domain:blog", { ok: false, error: "Import failed" });
	const [task] = domainTasks("blog");
	assert.equal(task.state, "failed");
	assert.equal(task.error, "Import failed");
	assert.equal(task.log, "partial\n");
});

test("running tasks come first, logs are capped, the finished list is short", () => {
	resetTasks();
	for (let i = 1; i <= FINISHED_PER_DOMAIN + 3; i += 1) {
		taskStarted("domain:blog", { domain: "blog", action: "db backup", taskId: i });
		taskFinished("domain:blog", { ok: true, log: `run ${i}` });
	}
	taskStarted("domain:blog", { domain: "blog", action: "db restore", taskId: 99 });
	taskOutput("domain:blog", "x".repeat(TASK_LOG_MAX + 50));

	const tasks = domainTasks("blog");
	assert.equal(tasks.length, FINISHED_PER_DOMAIN + 1);
	assert.equal(tasks[0].taskId, "99");
	assert.equal(tasks[0].log.length, TASK_LOG_MAX);
	assert.equal(tasks[1].taskId, String(FINISHED_PER_DOMAIN + 3), "newest finished first");
});

test("unknown keys are ignored", () => {
	resetTasks();
	assert.doesNotThrow(() => taskOutput("domain:none", "x"));
	assert.doesNotThrow(() => taskFinished("domain:none", { ok: true }));
	assert.deepEqual(domainTasks("none"), []);
});
