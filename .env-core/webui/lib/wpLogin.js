import crypto from "crypto";
import { spawn } from "child_process";
import { hasOneClickAdmin } from "../app/lib/projects.js";
import { getCachedSnapshot } from "./cli/cache.js";
import { isSafeDomain } from "./cli/shared.js";
import { siteRow } from "./siteFiles.js";

// One-click WP Admin (site page → Admin). A one-time link that signs the first
// administrator in, for local sites only:
//   1. a random token; only its SHA-256 goes into the site as a transient (60 s)
//   2. docker-env-login.php is written into the container's WordPress core folder:
//      WordPress keeps it in a Docker volume (wp-content is the only part that is your
//      project's files); Bedrock in web/wp, which Composer installs and git ignores
//   3. the link opens that script: it checks and deletes the token, sets the login
//      cookie, deletes itself and goes to wp-admin. So the script only exists between
//      the click and the sign-in; the next click writes it again.
// docker exec and WP-CLI straight from here, not the docker-env CLI: about a second.

const LOGIN_TTL_SECONDS = 60;
const LOGIN_SCRIPT_NAME = "docker-env-login.php";

// Where WordPress core is, per type: its container's service, its folder in the
// container, and its address on the site. The script sits next to wp-load.php.
const WORDPRESS_CORE = { service: "wordpress", dir: "/var/www/html", urlPath: "" };
const CORE_BY_TYPE = {
	wordpress: WORDPRESS_CORE,
	projects: WORDPRESS_CORE,
	bedrock: { service: "bedrock", dir: "/var/www/html/web/wp", urlPath: "/wp" },
};

export function wordpressCore(type) {
	return hasOneClickAdmin(type) ? CORE_BY_TYPE[type] || null : null;
}

export const LOGIN_SCRIPT = `<?php
// docker-env one-click admin login, for local development. docker-env writes this file
// into the container (not into wp-content) each time Admin is clicked, and it deletes
// itself once it has signed you in.
$token = isset($_GET['token']) ? (string) $_GET['token'] : '';
if (!preg_match('/^[a-f0-9]{64}$/', $token)) {
	http_response_code(400);
	exit('Invalid login link.');
}
define('WP_USE_THEMES', false);
require __DIR__ . '/wp-load.php';
$key = 'docker_env_login_' . hash('sha256', $token);
$user_id = (int) get_transient($key);
delete_transient($key);
if (!$user_id || !get_userdata($user_id)) {
	wp_die('This login link has expired or was already used. Click Admin in docker-env again.', 'Login link expired', array('response' => 403));
}
wp_set_current_user($user_id);
wp_set_auth_cookie($user_id, false);
// Only a successful sign-in removes the script: a bad or expired link leaves it for the
// real one. www-data owns the WordPress folder, so it may delete a file Docker wrote.
@unlink(__FILE__);
wp_safe_redirect(admin_url());
exit;
`;

// Stores the token's hash for the first administrator; prints the user id, or "none".
const SET_TOKEN_PHP = `$users = get_users(array('role' => 'administrator', 'number' => 1, 'orderby' => 'ID', 'order' => 'ASC', 'fields' => 'ID'));
if (!$users) { echo 'none'; return; }
set_transient('docker_env_login_' . getenv('DOCKER_ENV_LOGIN_HASH'), (int) $users[0], ${LOGIN_TTL_SECONDS});
echo (int) $users[0];`;

export function newLoginToken() {
	const token = crypto.randomBytes(32).toString("hex");
	return { token, hash: crypto.createHash("sha256").update(token).digest("hex") };
}

export function loginUrl(domainFull, token, urlPath = "") {
	return `https://${domainFull}${urlPath}/${LOGIN_SCRIPT_NAME}?token=${token}`;
}

// The WordPress container of a site: from the last snapshot, else docker-env's naming.
export function wordpressContainer(domain, snapshot = getCachedSnapshot(), service = "wordpress") {
	const project = (snapshot?.projects || []).find((item) => item.domain === domain);
	const suffix = new RegExp(`(^|-)${service}$`);
	const found = (project?.services || []).find((item) => suffix.test(item.service || item.name || ""));
	return found?.name || `${domain}-${service}`;
}

function docker(args, input = null, timeoutMs = 15000) {
	return new Promise((resolve) => {
		const child = spawn("docker", args, { env: process.env, stdio: ["pipe", "pipe", "pipe"] });
		let stdout = "";
		let stderr = "";
		const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
		child.stdout.on("data", (chunk) => (stdout += chunk));
		child.stderr.on("data", (chunk) => (stderr += chunk));
		child.on("error", (err) => {
			clearTimeout(timer);
			resolve({ code: 1, stdout, stderr: err.message });
		});
		child.on("close", (code) => {
			clearTimeout(timer);
			resolve({ code: code ?? 1, stdout, stderr });
		});
		if (input != null) child.stdin.end(input);
		else child.stdin.end();
	});
}

export async function createWpLogin(domain) {
	if (!isSafeDomain(domain)) return { status: 400, body: { ok: false, error: "Invalid domain" } };
	const row = siteRow(domain);
	if (!row) return { status: 404, body: { ok: false, error: "Unknown project" } };
	const core = wordpressCore(row.type);
	if (!core) {
		return { status: 400, body: { ok: false, error: "One-click login is for WordPress and Bedrock sites" } };
	}
	const container = wordpressContainer(domain, getCachedSnapshot(), core.service);

	// umask: docker exec has none, which would leave the script writable by everyone.
	const written = await docker(["exec", "-i", container, "sh", "-c", `umask 022 && cat > ${core.dir}/${LOGIN_SCRIPT_NAME}`], LOGIN_SCRIPT);
	if (written.code !== 0) {
		return { status: 409, body: { ok: false, error: "Start the site first: its WordPress container is not running." } };
	}

	const { token, hash } = newLoginToken();
	const result = await docker(["exec", "-e", "XDEBUG_MODE=off", "-e", `DOCKER_ENV_LOGIN_HASH=${hash}`, container, "wp", "eval", SET_TOKEN_PHP, "--allow-root"]);
	const userId = String(result.stdout).trim().split(/\s+/).pop();
	if (result.code !== 0 || !/^\d+$/.test(userId)) {
		const error = userId === "none" ? "This site has no administrator account." : "WordPress did not answer. Is the site installed?";
		return { status: 502, body: { ok: false, error } };
	}

	return { status: 200, body: { ok: true, url: loginUrl(row.domainFull, token, core.urlPath), expiresIn: LOGIN_TTL_SECONDS } };
}
