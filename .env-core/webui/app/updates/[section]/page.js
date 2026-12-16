import { notFound } from "next/navigation";
import UpdatesPage from "../../components/updates/UpdatesPage";
import { updatesSection } from "../../lib/updatesSections";
import { wipFeatureEnabled } from "../../../lib/features";

export const dynamic = "force-dynamic";

export async function generateMetadata(props) {
	const { section: id } = await props.params;
	const section = updatesSection([id]);
	return { title: section ? `${section.label} · Updates · docker-env` : "Updates · docker-env" };
}

// One section of the Updates page: /updates/<id> (app/lib/updatesSections.js).
export default async function UpdatesSection(props) {
	const { section: id } = await props.params;
	const section = updatesSection([id]);
	if (!section) notFound();
	return <UpdatesPage enabled={wipFeatureEnabled("updates")} section={section} />;
}
