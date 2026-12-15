import { notFound } from "next/navigation";
import SettingsPage from "../../components/settings/SettingsPage";
import { SETTINGS_SECTIONS, settingsSection } from "../../lib/settingsSections";
import { proSettingsSections } from "../../lib/pro";
import { wipFeatureEnabled } from "../../../lib/features";

// A core section, or one the PRO plugin adds (only id, label and hint: SettingsPage picks its card).
function findSection(id) {
	const core = settingsSection([id]);
	if (core) return !core.feature || wipFeatureEnabled(core.feature) ? core : null;
	if (!wipFeatureEnabled("pro")) return null;
	const pro = proSettingsSections(SETTINGS_SECTIONS.map((item) => item.id)).find((item) => item.id === id);
	return pro ? { id: pro.id, label: pro.label, hint: pro.hint, pro: true } : null;
}

export async function generateMetadata(props) {
	const { section: id } = await props.params;
	const section = findSection(id);
	return { title: section ? `${section.label} · Settings · docker-env` : "Settings · docker-env" };
}

export default async function SettingsSection(props) {
	const { section: id } = await props.params;
	const section = findSection(id);
	if (!section) notFound();
	return <SettingsPage section={section} />;
}
