// Where the login page sends you after signing in (?from=). Only a page of this Web UI:
// "//evil.example", "/\evil.example", "https://…" and "javascript:…" would all leave it,
// so the value is resolved against our own origin and anything that lands elsewhere is
// dropped. The login page itself is never a target.
export function safeRedirectPath(from, origin) {
	if (!from) return "/";
	let url;
	try {
		url = new URL(String(from), origin);
	} catch (err) {
		return "/";
	}
	if (url.origin !== new URL(origin).origin) return "/";
	if (url.pathname === "/login" || url.pathname.startsWith("/login/")) return "/";
	return `${url.pathname}${url.search}${url.hash}`;
}
