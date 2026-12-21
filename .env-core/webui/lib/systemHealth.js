// The System page's Health checks that Setup did not have: the local CA's expiry, ports
// and crashed sites. Each returns one checklist
// item ({ id, label, ok, hint, … }); buildSetup in diagnostics.js lists them.
// `scope: "system"` keeps an item off the Sites page's Setup bar, where these already
// show in their own way (the site's card).
// Containers docker-env does not manage are no check: running other apps next to it is
// fine. Sites lists them (Status → More → Not managed); a port they take fails Ports.
import crypto from "crypto";
import fs from "fs";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAY = 24 * 60 * 60 * 1000;

// When rootCA.pem stops being valid, or null when there is no readable certificate.
export function caExpiry(file) {
	try {
		const cert = new crypto.X509Certificate(fs.readFileSync(file));
		const until = new Date(cert.validTo);
		return Number.isFinite(until.getTime()) ? until : null;
	} catch {
		return null;
	}
}

// Local CA: present, and not expired (expiring within 30 days is a warning).
export function caItem(present, expires, now = Date.now()) {
	if (!present) {
		return { id: "certificate", label: "Local CA", ok: false, hint: "Run Nginx setup to create the local CA" };
	}
	if (!expires) return { id: "certificate", label: "Local CA", ok: true, hint: "rootCA.pem is present" };
	const when = `${MONTHS[expires.getUTCMonth()]} ${expires.getUTCFullYear()}`;
	const left = expires.getTime() - now;
	if (left <= 0) {
		return {
			id: "certificate",
			label: "Local CA",
			ok: false,
			hint: `rootCA.pem expired in ${when}: System → Nginx proxy → Reset SSL in the terminal`,
		};
	}
	if (left < 30 * DAY) {
		return { id: "certificate", label: "Local CA", ok: false, tone: "warn", hint: `rootCA.pem expires in ${when}` };
	}
	return { id: "certificate", label: "Local CA", ok: true, hint: `rootCA.pem is present · expires ${when}` };
}

// Ports: from portCheck (app/lib/system.js).
export function portsItem(check) {
	return { id: "ports", label: "Ports", ok: !!check.ok, hint: check.hint };
}

// Sites whose container stopped on its own (crashes.js); `sites` links to each.
export function crashesItem(projects) {
	const crashed = (projects || []).filter((project) => project.crash);
	const sites = crashed.map((project) => ({ domain: project.domain }));
	let hint = "No site has crashed";
	if (crashed.length === 1) {
		const crash = crashed[0].crash;
		const why = crash.oom ? "out of memory" : `exit ${crash.exitCode}`;
		hint = `${crashed[0].domain}: ${crash.service || crash.container} stopped (${why})`;
	} else if (crashed.length) {
		hint = `${crashed.length} sites have a crashed container`;
	}
	return { id: "crashes", label: "Crashes", scope: "system", ok: crashed.length === 0, hint, sites };
}
