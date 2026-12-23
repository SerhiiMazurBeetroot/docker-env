import Link from "next/link";
import { notFound } from "next/navigation";
import AppShell, { PageMain } from "../../components/layout/AppShell";
import DocsDisclosure from "../../components/docs/DocsDisclosure";
import MermaidDiagrams from "../../components/docs/MermaidDiagrams";
import { isDeveloperSection, isDevelopmentMode, listDocs, readDoc } from "../../../lib/docs";
import DevBadge from "../../components/ui/DevBadge";
import PageHeader from "../../components/ui/PageHeader";

export const dynamic = "force-dynamic";

// A page with fewer headings than this has no contents list: it fits on a screen or two.
const CONTENTS_FROM = 4;

export async function generateMetadata(props) {
	const params = await props.params;
	const slug = (params.slug || []).join("/");
	const doc = readDoc(slug);
	const developer = isDeveloperSection(slug);
	const devMode = isDevelopmentMode();
	if (developer && !devMode) {
		return { title: "Docs · docker-env" };
	}
	const section = developer ? "Developer docs" : "Docs";
	return { title: doc ? `${doc.title} · ${section}` : `${section} · docker-env` };
}

export default async function DocsPage(props) {
	const params = await props.params;
	const slug = (params.slug || []).join("/");
	const doc = readDoc(slug);
	if (!doc) {
		notFound();
	}
	const developer = isDeveloperSection(doc.slug);
	const devMode = isDevelopmentMode();
	if (developer && !devMode) {
		notFound();
	}
	const groups = listDocs(developer ? "developer" : "user");
	const menu = <DocsMenu groups={groups} current={doc.slug} developer={developer} devMode={devMode} />;
	const contents = doc.headings.length >= CONTENTS_FROM ? <DocsContents headings={doc.headings} /> : null;

	return (
		<AppShell active="docs">
			<PageMain>
				<PageHeader
					eyebrow={developer ? "Working on docker-env" : "Using docker-env"}
					title={developer ? "Developer docs" : "Docs"}
					badge={developer ? <DevBadge className="text-[11px] leading-[18px]" /> : null}
				/>
				{/* Menu, text, contents: three columns from `xl`, two from `lg` with the contents above
				    the text, and on phones both lists closed above it, so the text is on the first screen. */}
				<div
					className={`grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-8 ${
						contents ? "xl:grid-cols-[220px_minmax(0,1fr)_200px]" : ""
					}`}
				>
					<div>
						<DocsDisclosure label="Guide:" value={doc.title} className="lg:hidden">
							<nav aria-label="Docs pages">{menu}</nav>
						</DocsDisclosure>
						<nav aria-label="Docs pages" className="hidden lg:sticky lg:top-6 lg:block">
							{menu}
						</nav>
					</div>
					<div className="min-w-0">
						{contents ? (
							<DocsDisclosure label="On this page" className="mb-6 xl:hidden">
								<nav aria-label="On this page">{contents}</nav>
							</DocsDisclosure>
						) : null}
						<article className="doc-prose min-w-0" dangerouslySetInnerHTML={{ __html: doc.html }} />
					</div>
					{contents ? (
						<nav
							aria-label="On this page"
							className="hidden xl:sticky xl:top-6 xl:block xl:max-h-[calc(100vh-3rem)] xl:self-start xl:overflow-y-auto"
						>
							<div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">On this page</div>
							{contents}
						</nav>
					) : null}
					<MermaidDiagrams slug={doc.slug} />
				</div>
			</PageMain>
		</AppShell>
	);
}

function DocsMenu({ groups, current, developer, devMode }) {
	const tab = "inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-center";
	return (
		<>
			{devMode ? (
				<div className="mb-5 flex rounded-lg border border-line p-0.5 text-xs font-semibold">
					<Link href="/docs" className={`${tab} ${developer ? "text-muted hover:text-fg" : "bg-raised text-fg"}`}>
						Using
					</Link>
					<Link href="/docs/dev" className={`${tab} ${developer ? "bg-raised text-fg" : "text-muted hover:text-fg"}`}>
						Developing
						<DevBadge />
					</Link>
				</div>
			) : null}
			{groups.map((group) => (
				<div key={group.id} className="mb-6 last:mb-0">
					<div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">{group.title}</div>
					<ul className="m-0 list-none space-y-1 p-0">
						{group.pages.map((page) => {
							const active = page.slug === current;
							return (
								<li key={page.rel}>
									<Link
										href={page.slug ? `/docs/${page.slug}` : "/docs"}
										aria-current={active ? "page" : undefined}
										className={`block rounded-lg px-2.5 py-1.5 text-sm ${
											active ? "bg-raised font-semibold text-fg" : "text-muted hover:text-fg"
										}`}
									>
										{page.title}
									</Link>
								</li>
							);
						})}
					</ul>
				</div>
			))}
		</>
	);
}

// The page's own headings; ### ones are indented under their ##.
function DocsContents({ headings }) {
	return (
		<ul className="m-0 list-none space-y-0.5 p-0">
			{headings.map((item, index) => (
				<li key={`${item.id}-${index}`}>
					<a
						href={`#${item.id}`}
						className={`block rounded-md py-1.5 pr-2 text-[13px] leading-5 text-muted hover:text-fg xl:py-1 ${item.level > 2 ? "pl-5" : "pl-2"}`}
					>
						{item.title}
					</a>
				</li>
			))}
		</ul>
	);
}
