"use client";

import Link from "next/link";
import { useState } from "react";
import useSiteGit from "./useSiteGit";
import { Panel, Row } from "./pageParts";
import { gitBlocked, gitSummary, providerLabel, repoWebUrl, sshHint } from "../../lib/git";
import { timeAgo } from "../../lib/format";
import CardButton from "../ui/CardButton";
import { IconDownload, IconExternal, IconRestart, IconUpload, IconWarn, Spinner } from "../ui/Icons";

/*
 * Site page → Git: the site's repository (the site folder, or its content folder such as
 * wp-content). Shows the branch, its upstream, what waits to be pushed or pulled (as of
 * the last fetch) and local changes; Fetch, Pull (fast-forward only) and Push run in the
 * console through onRun(action, domain, onFinish). github.com and gitlab.com use the token
 * saved in the terminal, also for an SSH remote. Commits are made in an editor or terminal.
 */
export default function SiteGit({ project, busy, onRun }) {
	const domain = project.domain;
	const { info, error, loading, load, reload } = useSiteGit(domain);
	const [running, setRunning] = useState("");

	async function run(action) {
		setRunning(action);
		await onRun?.(action, domain, () => load());
		setRunning("");
	}

	if (error && !info) return <p className="m-0 text-sm text-danger">{error}</p>;
	if (!info) {
		return (
			<p className="m-0 flex items-center gap-2 text-sm text-muted">
				<Spinner className="h-4 w-4" /> Reading the repository…
			</p>
		);
	}
	if (!info.repo) {
		return (
			<div className="rounded-2xl border border-dashed border-line bg-panel/60 px-6 py-10 text-center text-sm text-muted">
				<p className="m-0">This site&apos;s folder is not a Git repository.</p>
				<p className="m-0 mt-1 text-xs">
					Make one in the terminal: site menu → More → Git → Create GitHub repo or Create GitLab repo. Or run{" "}
					<code className="font-mono">git init</code> in the site&apos;s folder.
				</p>
			</div>
		);
	}

	const siteBusy = !!busy[domain] || info.busy || !!running;
	const webUrl = repoWebUrl(info);
	const fetched = info.fetchedAt ? timeAgo(new Date(info.fetchedAt * 1000).toISOString()) : "";
	const sshBlocked = info.protocol === "ssh" && !info.tokenSaved;

	return (
		<div className="grid gap-5">
			{sshBlocked ? (
				<p className="m-0 flex items-start gap-2 rounded-2xl border border-warn/40 bg-warn/10 px-4 py-3 text-sm text-warn">
					<IconWarn className="mt-0.5 h-4 w-4 shrink-0" />
					<span>
						{sshHint(info)}{" "}
						<Link href="/settings/git" className="font-semibold text-warn underline underline-offset-2">
							Open Git access
						</Link>
					</span>
				</p>
			) : null}

			<Panel
				title="Repository"
				hint={gitSummary(info)}
				action={
					<CardButton
						label="Read again"
						icon={<IconRestart />}
						iconOnly
						disabled={loading || siteBusy}
						loading={loading && !running}
						onClick={reload}
					/>
				}
			>
				<dl className="m-0">
					<Row label="Branch">
						{info.detached ? (
							<span className="text-warn">Detached HEAD (no branch checked out)</span>
						) : (
							<span className="font-mono text-[13px]">
								{info.branch}
								{info.upstream ? <span className="text-muted"> → {info.upstream}</span> : null}
							</span>
						)}
					</Row>
					<Row label="Remote" note={info.remote ? `${info.remote} · ${info.protocol.toUpperCase()}` : ""}>
						{info.remote ? (
							<span className="flex min-w-0 flex-wrap items-center gap-2">
								{webUrl ? (
									<a
										href={webUrl}
										target="_blank"
										rel="noreferrer"
										className="inline-flex min-w-0 items-center gap-1 font-mono text-[13px] text-accent no-underline hover:underline"
									>
										<span className="truncate">
											{providerLabel(info)} · {info.repoPath}
										</span>
										<IconExternal />
									</a>
								) : (
									<span className="truncate font-mono text-[13px]">{info.url}</span>
								)}
								{info.provider !== "other" ? (
									<span
										className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${info.tokenSaved ? "bg-ok/10 text-ok" : "bg-fg/[0.06] text-muted"}`}
									>
										{info.tokenSaved ? "token saved" : "no token"}
									</span>
								) : null}
								{info.provider !== "other" && !info.tokenSaved ? (
									<Link href="/settings/git" className="text-xs text-accent no-underline hover:underline">
										Add a token
									</Link>
								) : null}
							</span>
						) : (
							<span className="text-muted">None</span>
						)}
					</Row>
					<Row label="Sync" note={info.upstream ? (fetched ? `As of the last fetch, ${fetched}.` : "Not fetched yet: Fetch to compare.") : ""}>
						{info.upstream ? (
							<span className="flex flex-wrap gap-3 text-[13px]">
								<span className={info.ahead ? "text-accent" : "text-muted"}>↑ {info.ahead} to push</span>
								<span className={info.behind ? "text-accent" : "text-muted"}>↓ {info.behind} to pull</span>
							</span>
						) : (
							<span className="text-muted">{info.detached ? "—" : "No upstream yet: the first Push sets it."}</span>
						)}
					</Row>
					<Row
						label="Changes"
						note={info.changed || info.untracked ? "Commit them in your editor or a terminal; Pull waits until changed files are committed." : ""}
					>
						{info.changed || info.untracked ? (
							<span className="text-[13px]">
								{info.changed ? <span className="text-warn">{info.changed} changed</span> : null}
								{info.changed && info.untracked ? <span className="text-muted"> · </span> : null}
								{info.untracked ? <span className="text-muted">{info.untracked} untracked</span> : null}
							</span>
						) : (
							<span className="text-muted">Nothing to commit</span>
						)}
					</Row>
					<Row label="Last commit" last>
						{info.last ? (
							<span className="block min-w-0">
								<span className="font-mono text-[12px] text-muted">{info.last.hash}</span>{" "}
								<span className="break-words">{info.last.subject}</span>
								<span className="block text-xs text-muted">
									{info.last.author} · {timeAgo(info.last.date)}
								</span>
							</span>
						) : (
							<span className="text-muted">No commits yet</span>
						)}
					</Row>
				</dl>
				<div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-3">
					<GitButton action="fetch" label="Fetch" icon={<IconRestart />} info={info} disabled={siteBusy} running={running} onRun={run} />
					<GitButton
						action="pull"
						label={info.behind ? `Pull ${info.behind}` : "Pull"}
						icon={<IconDownload />}
						info={info}
						disabled={siteBusy}
						running={running}
						onRun={run}
					/>
					<GitButton
						action="push"
						label={info.ahead ? `Push ${info.ahead}` : "Push"}
						icon={<IconUpload />}
						info={info}
						disabled={siteBusy}
						running={running}
						onRun={run}
					/>
					<span className="ml-auto text-[11px] text-muted">
						Pull only fast-forwards; Push is never forced. In <span className="font-mono">{info.path}</span>
					</span>
				</div>
			</Panel>
		</div>
	);
}

function GitButton({ action, label, icon, info, disabled, running, onRun }) {
	const blocked = gitBlocked(info, action);
	return (
		<span title={blocked || undefined}>
			<CardButton label={label} icon={icon} disabled={disabled || !!blocked} loading={running === action} onClick={() => onRun(action)} />
		</span>
	);
}
