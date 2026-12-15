// The PRO plugin's pages (webui/pro/ui.js, bundled as "@pro/ui"; lib/pro.js describes the
// contract). Plain data, read by the server (which settings pages exist) and the browser
// (what to show). A plugin for another plugin API version adds nothing.
import proUi from "@pro/ui";

export const PRO_API = 1;

const ID_RE = /^[a-z0-9][a-z0-9-]*$/;

const plugin = proUi && typeof proUi === "object" && proUi.api === PRO_API ? proUi : null;

function valid(list, component, taken) {
	if (!Array.isArray(list)) return [];
	return list.filter((item) => item && ID_RE.test(item.id || "") && !taken.includes(item.id) && typeof item.label === "string" && item[component]);
}

// Settings sections the plugin adds: { id, label, hint, Card, pro: true }. Ids the core
// uses already are skipped.
export function proSettingsSections(coreIds = []) {
	return valid(plugin?.settings, "Card", coreIds).map((item) => ({ ...item, hint: item.hint || "", pro: true }));
}

// Site page sections the plugin adds: { id, label, when?, Component, pro: true }.
export function proSiteTabs(coreIds = []) {
	return valid(plugin?.siteTabs, "Component", coreIds).map((item) => ({ ...item, pro: true }));
}
