import { notFound } from "next/navigation";
import SettingsPage from "../../components/settings/SettingsPage";
import { settingsSection } from "../../lib/settingsSections";

export async function generateMetadata(props) {
	const { section: id } = await props.params;
	const section = settingsSection([id]);
	return { title: section ? `${section.label} · Settings · docker-env` : "Settings · docker-env" };
}

export default async function SettingsSection(props) {
	const { section: id } = await props.params;
	const section = settingsSection([id]);
	if (!section) notFound();
	return <SettingsPage section={section} />;
}
