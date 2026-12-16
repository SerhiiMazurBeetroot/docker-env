import UpdatesPage from "../components/updates/UpdatesPage";
import { UPDATES_SECTIONS } from "../lib/updatesSections";
import { wipFeatureEnabled } from "../../lib/features";

export const dynamic = "force-dynamic";

export const metadata = {
	title: "Updates · docker-env",
};

// /updates opens Overview; each section also has its own page, /updates/<id>.
export default function Updates() {
	return <UpdatesPage enabled={wipFeatureEnabled("updates")} section={UPDATES_SECTIONS[0]} />;
}
