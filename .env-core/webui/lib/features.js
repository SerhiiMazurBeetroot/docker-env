import fs from "fs";
import path from "path";
import { developmentModeRequested, isDevelopmentMode } from "./docs.js";
import { envDir } from "./paths.js";

function featuresFile() {
	return path.join(envDir(), ".env-core", "sh", "core", "wip_features.ids");
}

function wipFeatureIds() {
	try {
		return fs
			.readFileSync(featuresFile(), "utf8")
			.split(/\r?\n/)
			.map((line) => line.replace(/#.*/, "").trim())
			.filter(Boolean);
	} catch {
		return [];
	}
}

export function wipFeatureEnabled(id) {
	return wipFeatureIds().includes(id) && isDevelopmentMode();
}

// PRO: for everyone once "pro" is not a WIP feature, else only in developer mode
// (sh/core/pro.sh: pro_enabled). The license still decides whether the plugin runs.
export function proEnabled() {
	return !wipFeatureIds().includes("pro") || isDevelopmentMode();
}

// Settings → License: with PRO, or when ENV_MODE=development waits for a developer license
// (the way to add one). The terminal's System → License follows the same rule.
export function licenseSettingsEnabled() {
	return proEnabled() || developmentModeRequested();
}

// What the page may show: WIP features, plus "pro" and "license".
export function wipFeatureMap() {
	const enabled = isDevelopmentMode();
	return {
		...Object.fromEntries(wipFeatureIds().map((id) => [id, enabled])),
		pro: proEnabled(),
		license: licenseSettingsEnabled(),
	};
}

// A feature id as wipFeatureMap names it.
export function featureEnabled(id) {
	if (id === "pro") return proEnabled();
	if (id === "license") return licenseSettingsEnabled();
	return wipFeatureEnabled(id);
}

const DEVELOPER_ONLY = "This is a developer feature. It needs ENV_MODE=development and a license with the dev feature.";

export function wipFeatureDenied(id) {
	if (featureEnabled(id)) return null;
	return { status: 403, body: { ok: false, error: DEVELOPER_ONLY } };
}
