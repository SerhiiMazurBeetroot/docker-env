import SettingsPage from "../components/settings/SettingsPage";
import { SETTINGS_SECTIONS } from "../lib/settingsSections";

const first = SETTINGS_SECTIONS[0];

export const metadata = {
	title: `${first.label} · Settings · docker-env`,
};

// /settings opens the first section; each section also has its own page, /settings/<id>.
export default function Settings() {
	return <SettingsPage section={first} />;
}
