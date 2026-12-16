// A site's Git repository as the Git tab shows it (GET /api/projects/<domain>/git).

const PROVIDERS = { github: "GitHub", gitlab: "GitLab" };

export function providerLabel(info) {
	return PROVIDERS[info?.provider] || info?.host || "";
}

// One line: the branch and what is waiting. "main · 2 to push · 1 to pull".
export function gitSummary(info) {
	if (!info) return "";
	if (!info.repo) return "Not a Git repository";
	if (info.detached) return "Detached HEAD";
	if (!info.upstream) return `${info.branch} · not pushed yet`;
	const parts = [];
	if (info.ahead) parts.push(`${info.ahead} to push`);
	if (info.behind) parts.push(`${info.behind} to pull`);
	if (!parts.length) parts.push(info.fetchedAt ? "up to date" : "not fetched yet");
	return [info.branch, ...parts].join(" · ");
}

// The repository's web page, for github.com and gitlab.com.
export function repoWebUrl(info) {
	if (!PROVIDERS[info?.provider] || !info.host || !info.repoPath) return "";
	return `https://${info.host}/${info.repoPath}`;
}

// Why a button is off, or "" when it can run. The shell checks the same again.
export function gitBlocked(info, action) {
	if (!info?.repo) return "Not a Git repository";
	if (!info.remote) return "This repository has no remote";
	if (info.protocol === "ssh" && !info.tokenSaved) return sshHint(info);
	if (action === "fetch") return "";
	if (action === "push" && PROVIDERS[info.provider] && !info.tokenSaved) {
		return `Pushing to ${PROVIDERS[info.provider]} needs a token: save one in Settings → Git accounts`;
	}
	if (info.detached) return "No branch is checked out";
	if (action === "pull") {
		if (!info.upstream) return `${info.branch} has no upstream branch yet: push it first`;
		if (info.changed) return "Commit or stash your changes first";
	}
	return "";
}

export function sshHint(info) {
	if (PROVIDERS[info?.provider]) {
		return `The remote uses SSH and the Web UI has no SSH keys. Save a ${PROVIDERS[info.provider]} token in Settings → Git accounts and it pushes and pulls over HTTPS with it.`;
	}
	return `The remote uses SSH on ${info?.host || "its host"} and the Web UI has no SSH keys: use a terminal for this one.`;
}
