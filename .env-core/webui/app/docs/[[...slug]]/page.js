import Link from "next/link";
import { notFound } from "next/navigation";
import AppShell, { PageMain } from "../../components/layout/AppShell";
import DocsContents from "../../components/docs/DocsContents";
import DocsDisclosure from "../../components/docs/DocsDisclosure";
import DocsMenuGroup from "../../components/docs/DocsMenuGroup";
import DocsSearch from "../../components/docs/DocsSearch";
import MermaidDiagrams from "../../components/docs/MermaidDiagrams";
import { docNeighbours, docsSearchEntries, isDeveloperSection, isDevelopmentMode, listDocs, readDoc } from "../../../lib/docs";
import DevBadge from "../../components/ui/DevBadge";
import { IconBook, IconLayers, IconTerminal } from "../../components/ui/Icons";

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
	const home = developer ? { href: "/docs/dev", title: "Developer docs" } : { href: "/docs", title: "Docs" };
	const group = groups.find((item) => item.pages.some((page) => page.slug === doc.slug));
	const { previous, next } = docNeighbours(groups, doc.slug);
	const menu = <DocsMenu groups={groups} entries={docsSearchEntries(groups)} current={doc.slug} developer={developer} devMode={devMode} />;
	const contents = doc.headings.length >= CONTENTS_FROM ? <DocsContents key={doc.slug} headings={doc.headings} /> : null;

	return (
		<AppShell active="docs">
			<PageMain>
				{/* Menu, text, contents: three columns from `xl`, two from `lg` with the contents above
				    the text, and on phones both lists closed above it, so the text is on the first screen.
				    From `lg` the menu is a full-height column against the sidebar (PageMain's padding undone). */}
				<div
					className={`grid grid-cols-[minmax(0,1fr)] gap-3 lg:-mb-8 lg:-ml-8 lg:-mt-6 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-8 ${
						contents ? "xl:grid-cols-[240px_minmax(0,1fr)_208px]" : ""
					}`}
				>
					<div>
						<DocsDisclosure label="Guide:" value={doc.title} className="lg:hidden">
							<nav aria-label="Docs pages">{menu}</nav>
						</DocsDisclosure>
						<nav
							aria-label="Docs pages"
							className="hidden border-r border-line px-4 py-6 lg:sticky lg:top-0 lg:block lg:h-screen lg:overflow-y-auto"
						>
							{menu}
						</nav>
					</div>
					<div className="mx-auto w-full min-w-0 max-w-[44rem] lg:pb-12 lg:pt-7">
						{contents ? (
							<DocsDisclosure label="On this page" className="mb-6 xl:hidden">
								<nav aria-label="On this page">{contents}</nav>
							</DocsDisclosure>
						) : null}
						<nav aria-label="Breadcrumb" className="mb-5 mt-3 lg:mt-0">
							<ol className="m-0 flex list-none flex-wrap gap-x-2 gap-y-1 p-0 text-[13px] font-medium text-muted">
								<li>
									<Link href={home.href} className="text-muted hover:text-fg">
										{home.title}
									</Link>
								</li>
								{group ? (
									<li className="flex gap-2">
										<Slash />
										{group.title}
									</li>
								) : null}
								<li className="flex gap-2 text-fg" aria-current="page">
									<Slash />
									{doc.title}
								</li>
							</ol>
						</nav>
						<article className="doc-prose min-w-0" dangerouslySetInnerHTML={{ __html: doc.html }} />
						{previous || next ? (
							<nav aria-label="Previous and next page" className="mt-12 grid gap-3 sm:grid-cols-2">
								{previous ? <NeighbourLink page={previous} label="Previous" rel="prev" /> : null}
								{next ? <NeighbourLink page={next} label="Next" rel="next" className="sm:col-start-2 sm:text-right" /> : null}
							</nav>
						) : null}
					</div>
					{contents ? (
						<nav
							aria-label="On this page"
							className="hidden xl:sticky xl:top-0 xl:block xl:max-h-screen xl:self-start xl:overflow-y-auto xl:py-7"
						>
							<div className="mb-3 text-[13px] text-muted">On this page</div>
							{contents}
						</nav>
					) : null}
					<MermaidDiagrams slug={doc.slug} />
				</div>
			</PageMain>
		</AppShell>
	);
}

function docHref(page) {
	return page.slug ? `/docs/${page.slug}` : "/docs";
}

function Slash() {
	return (
		<span aria-hidden="true" className="text-muted">
			/
		</span>
	);
}

function NeighbourLink({ page, label, rel, className = "" }) {
	return (
		<Link
			href={docHref(page)}
			rel={rel}
			className={`block rounded-xl border border-line bg-panel/90 px-4 py-3 transition hover:border-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 ${className}`}
		>
			<span className="block text-[12px] text-muted">{label}</span>
			<span className="mt-0.5 block text-sm font-semibold text-fg">{page.title}</span>
		</Link>
	);
}

const GROUP_ICONS = { use: IconBook, projects: IconLayers, dev: IconTerminal, wip: IconLayers };

function DocsMenu({ groups, entries, current, developer, devMode }) {
	const tab = "inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-center";
	return (
		<>
			{devMode ? (
				<div className="mb-3 flex rounded-xl border border-line bg-raised p-1 text-[13px] font-semibold">
					<Link href="/docs" className={`${tab} ${developer ? "text-muted hover:text-fg" : "bg-ink text-fg"}`}>
						Using
					</Link>
					<Link href="/docs/dev" className={`${tab} ${developer ? "bg-ink text-fg" : "text-muted hover:text-fg"}`}>
						Developing
						<DevBadge />
					</Link>
				</div>
			) : null}
			<DocsSearch entries={entries}>
				{groups.map((group) => {
					const Icon = GROUP_ICONS[group.id] || IconBook;
					const holdsCurrent = group.pages.some((page) => page.slug === current);
					return (
						<DocsMenuGroup key={group.id} title={group.title} icon={<Icon />} current={holdsCurrent ? current || "home" : ""}>
							{group.pages.map((page) => {
								const active = page.slug === current;
								return (
									<li key={page.rel}>
										<Link
											href={docHref(page)}
											aria-current={active ? "page" : undefined}
											className={`block rounded-lg px-3 py-2 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 ${
												active ? "bg-raised font-semibold text-fg" : "text-muted hover:bg-fg/5 hover:text-fg"
											}`}
										>
											{page.title}
										</Link>
									</li>
								);
							})}
						</DocsMenuGroup>
					);
				})}
			</DocsSearch>
		</>
	);
}
