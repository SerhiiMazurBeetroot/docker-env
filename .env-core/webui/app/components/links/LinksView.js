"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { timeAgo } from "../../lib/format";
import {
	ALL,
	buildFilters,
	buildLauncher,
	filterItems,
	groupItems,
	iconSrc,
	launcherEnter,
	linkInitials,
	markOpened,
	moveKey,
	nameHash,
	searchItems,
	searchSuggestions,
	shortUrl,
} from "../../lib/links";
import { typeWash } from "../../lib/projects";
import { typeLogo } from "../../lib/typeLogos";
import { isBuildingProject, waitLabel } from "../../lib/waiting";
import { useSiteActions } from "../actions/SiteActionsProvider";
import { TypeTile } from "../dashboard/card/parts";
import { useConfirm } from "../ui/Dialog";
import { IconExternal, IconPlay, IconPlus, IconTrash, Spinner } from "../ui/Icons";
import Skeleton from "../ui/Skeleton";
import { FilterChips, GroupPicker, IconFolder } from "./GroupMenus";
import LinkDialog from "./LinkDialog";
import useLinks, {
	deleteGroup,
	hideSuggestion,
	orderFavorites,
	orderGroups,
	removeLink,
	renameGroup,
	setFavorite,
	setItemGroup,
	showHiddenSuggestions,
	useLinkStatus,
} from "./useLinks";

// The chip you picked, kept in this browser.
const FILTER_KEY = "docker-env.links.filter";
const filterListeners = new Set();
function subscribeFilter(listener) {
	filterListeners.add(listener);
	return () => filterListeners.delete(listener);
}
function readFilter() {
	try {
		return window.localStorage.getItem(FILTER_KEY) || ALL;
	} catch {
		return ALL;
	}
}
function saveFilter(id) {
	try {
		window.localStorage.setItem(FILTER_KEY, id);
	} catch {
		// private mode: only for this visit
	}
	for (const listener of filterListeners) listener();
}

/*
 * Links page (/?view=links): everything you open, sites and links alike.
 *   Chips       All, your groups, Running, Docker projects, site types: one shows only those
 *   Favorites   what you starred (★ on any row), as cards, in your order
 *   Most used   the few you open most that are not favorites, counted for you
 *   Your groups one section each (Work, Trade …), sites and links together
 *   All sites   every site in no group, most opened first; a stopped one offers Start
 *   All links   every link in no group, by Docker project
 *   Found on Docker   running containers with a web port and no link yet
 * Typing in the search box swaps all of it for one list of matches; Enter opens the first.
 * Managing sites (stop, rebuild, delete …) stays on the Sites page.
 * `adding` / `onAdding`: the Add link dialog, opened from the page header too.
 */
export default function LinksView({ projects, adding, onAdding }) {
	const { links, favorites, groups, siteGroups, containers, opens, suggestions, dismissed, docker, loaded, error } = useLinks();
	const linkStatus = useLinkStatus();
	const { busy, pending, run } = useSiteActions();
	const [query, setQuery] = useState("");
	const [editing, setEditing] = useState(null);
	const [note, setNote] = useState("");
	const [confirm, confirmDialog] = useConfirm();

	const page = useMemo(
		() => buildLauncher({ projects, links, opens, favorites, containers, groups, siteGroups }),
		[projects, links, opens, favorites, containers, groups, siteGroups],
	);
	const isUp = (item) => (item.kind === "site" ? item.running : linkStatus[item.openId] === "up");
	const filters = buildFilters(page, { isUp, typeLabel: (type) => typeLogo(type)?.name || type });
	const saved = useSyncExternalStore(subscribeFilter, readFilter, () => ALL);
	const filter = loaded && filters.some((item) => item.id === saved) ? saved : ALL;
	const chip = filters.find((item) => item.id === filter);
	const shown = filter === ALL ? null : filterItems(page, filter, { isUp });
	const groupList = page.groups.map((group) => group.name);
	const searching = Boolean(query.trim());
	const results = searching ? searchItems(query, shown || [...page.sites, ...page.links]) : [];
	const foundSuggestions = useMemo(() => (searching ? searchSuggestions(query, suggestions) : suggestions), [searching, query, suggestions]);
	const linkGroups = useMemo(() => groupItems(page.loose.links), [page.loose.links]);
	const hasGroups = page.groups.length > 0;

	async function act(work) {
		setNote("");
		try {
			await work();
		} catch (err) {
			setNote(err.message);
		}
	}

	async function remove(item) {
		const ok = await confirm({
			title: `Remove ${item.name}?`,
			message: `${item.address} leaves your links${item.favorite ? " and your favorites" : ""}. The page itself is not touched.`,
			confirmLabel: "Remove",
			danger: true,
		});
		if (ok) act(() => removeLink(item.link.id));
	}

	function onSearchKey(event) {
		if (event.key === "Escape" && query) {
			event.preventDefault();
			setQuery("");
			return;
		}
		if (event.key !== "Enter") return;
		event.preventDefault();
		const next = launcherEnter(results);
		if (next?.open) {
			markOpened(next.open.openId);
			window.open(next.open.url, "_blank", "noopener,noreferrer");
		} else if (next?.start) {
			run.site("start", next.start);
		}
	}

	// What every row and card needs to draw an item.
	const shared = {
		statusOf: (item) => itemStatus(item, { busy, pending, linkStatus }),
		onStar: (item) => act(() => setFavorite(item.key, !item.favorite)),
		onStart: (item) => run.site("start", item.name),
		onEdit: (item) => setEditing({ ...item.link, favorite: item.favorite }),
		onRemove: remove,
		groups: groupList,
		onGroup: (item, name) => act(() => setItemGroup(item.key, name)),
	};

	async function removeGroup(name) {
		const items = page.groups.find((group) => group.name === name)?.items || [];
		const count = (kind, word) => {
			const n = items.filter((item) => item.kind === kind).length;
			return n ? `${n} ${word}${n === 1 ? "" : "s"}` : "";
		};
		const what = [count("site", "site"), count("link", "link")].filter(Boolean).join(" and ") || "Nothing";
		const ok = await confirm({
			title: `Delete the group ${name}?`,
			message: `${what} in it stay${items.length === 1 ? "s" : ""}, in no group. Nothing else is removed.`,
			confirmLabel: "Delete group",
			danger: true,
		});
		if (!ok) return;
		saveFilter(ALL);
		act(() => deleteGroup(name));
	}
	const favoriteKeys = page.favorites.map((item) => item.key);
	const dialogLink = editing || (adding && typeof adding === "object" ? adding : null);

	return (
		<div className="grid grid-cols-[minmax(0,1fr)] gap-7">
			<label className="relative block">
				<span className="sr-only">Search sites and links</span>
				<IconSearch />
				<input
					type="search"
					value={query}
					onChange={(event) => setQuery(event.target.value)}
					onKeyDown={onSearchKey}
					placeholder="Search sites and links · Enter opens the first"
					className="h-10 w-full rounded-xl border border-line bg-panel/80 pl-9 pr-3 text-sm outline-none placeholder:text-muted focus:border-accent/50"
				/>
			</label>

			{loaded ? (
				<FilterChips
					filters={filters}
					active={filter}
					onPick={saveFilter}
					groups={groupList}
					onRename={(from, to) =>
						act(async () => {
							const result = await renameGroup(from, to);
							saveFilter(`group:${result.group}`);
						})
					}
					onMove={(name, step) => act(() => orderGroups(moveKey(groupList, name, step)))}
					onDelete={removeGroup}
				/>
			) : null}

			{note || error ? <p className="m-0 rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-[13px] text-danger">{note || error}</p> : null}

			{searching ? (
				results.length ? (
					<Section title="Results" count={results.length}>
						{results.map((item) => (
							<ItemRow key={item.key} item={item} {...shared} showKind />
						))}
					</Section>
				) : (
					<p className="m-0 px-1 text-[13px] text-muted">
						No site or link {shown ? `in ${chip?.label} ` : ""}matches “{query.trim()}”. Esc clears the search.
					</p>
				)
			) : shown ? (
				<Section
					title={chip?.label || "Group"}
					icon={chip?.kind === "group" ? <IconFolder filled className="h-3.5 w-3.5 text-accent/80" /> : null}
					count={shown.length}
					hint={chip?.kind === "group" ? "Your group · ⋯ on its chip renames or deletes it" : "Filled in for you"}
				>
					{shown.map((item) => (
						<ItemRow key={item.key} item={item} {...shared} showKind />
					))}
				</Section>
			) : (
				<>
					<section aria-label="Favorites">
						<SectionTitle title="Favorites" icon={<IconStar filled className="h-3.5 w-3.5 text-warn" />} hint="Starred by you" count={page.favorites.length} />
						{page.favorites.length ? (
							<ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-3 p-0">
								{page.favorites.map((item, index) => (
									<FavoriteCard
										key={item.key}
										item={item}
										{...shared}
										first={index === 0}
										last={index === page.favorites.length - 1}
										onMove={(step) => act(() => orderFavorites(moveKey(favoriteKeys, item.key, step)))}
									/>
								))}
							</ul>
						) : (
							<p className="m-0 flex items-center gap-2 rounded-2xl border border-dashed border-line px-4 py-5 text-[13px] text-muted">
								<IconStar className="h-4 w-4 shrink-0" />
								Star a site or link below to keep it here, one click away.
							</p>
						)}
					</section>

					{page.mostUsed.length ? (
						<Section title="Most used" hint="Counted when you open them, here, from a site card or ⌘K">
							{page.mostUsed.map((item) => (
								<ItemRow key={item.key} item={item} {...shared} showKind />
							))}
						</Section>
					) : null}

					{page.groups.map((group) => (
						<Section key={group.name} title={group.name} icon={<IconFolder filled className="h-3.5 w-3.5 text-accent/80" />} count={group.items.length}>
							{group.items.map((item) => (
								<ItemRow key={item.key} item={item} {...shared} />
							))}
						</Section>
					))}

					{page.loose.sites.length ? (
						<Section
							title={hasGroups ? "Other sites" : "All sites"}
							count={page.loose.sites.length}
							hint="Stop, rebuild and the rest are on the Sites page"
						>
							{page.loose.sites.map((item) => (
								<ItemRow key={item.key} item={item} {...shared} />
							))}
						</Section>
					) : null}

					{!loaded ? (
						<Section title="All links">
							<li className="px-3.5 py-3">
								<Skeleton className="h-8 rounded-lg" />
							</li>
						</Section>
					) : page.loose.links.length ? (
						<Section title={hasGroups ? "Other links" : "All links"} count={page.loose.links.length}>
							{linkGroups.map((group) => (
								<GroupRows
									key={`${group.docker ? "d" : "g"}:${group.name}`}
									name={linkGroups.length > 1 || group.docker ? group.name : ""}
									docker={group.docker}
								>
									{group.items.map((item) => (
										<ItemRow key={item.key} item={item} inGroup={group.docker} {...shared} />
									))}
								</GroupRows>
							))}
						</Section>
					) : page.links.length ? null : (
						<Section title="All links">
							<li className="px-3.5 py-4 text-[13px] text-muted">
								Pages you open often that docker-env does not run: a local tool on its port, staging, docs.{" "}
								<button type="button" onClick={() => onAdding(true)} className="font-semibold text-accent hover:opacity-90">
									Add a link
								</button>
							</li>
						</Section>
					)}
				</>
			)}

			{!shown && (foundSuggestions.length || (!searching && (dismissed || !docker))) ? (
				<Section title="Found on Docker" hint="Running containers with a web port and no link yet" dashed>
					{!docker ? <li className="px-3.5 py-3 text-[13px] text-muted">Docker did not answer, so nothing could be looked up.</li> : null}
					{foundSuggestions.map((item) => (
						<SuggestionRow
							key={item.key}
							item={item}
							onAdd={() => onAdding({ name: item.name, url: item.url, container: item.container })}
							onHide={() => act(() => hideSuggestion(item.key))}
						/>
					))}
					{docker && !foundSuggestions.length ? (
						<li className="px-3.5 py-3 text-[13px] text-muted">Nothing new: every running container with a web port has a link or is hidden.</li>
					) : null}
					{dismissed && !searching ? (
						<li className="px-3.5 py-2">
							<button type="button" onClick={() => act(showHiddenSuggestions)} className="text-[12px] font-semibold text-accent hover:opacity-90">
								Suggest the {dismissed} hidden one{dismissed === 1 ? "" : "s"} again
							</button>
						</li>
					) : null}
				</Section>
			) : null}

			<LinkDialog
				open={Boolean(dialogLink) || adding === true}
				link={dialogLink}
				groups={groupList}
				onClose={() => {
					setEditing(null);
					onAdding(false);
				}}
			/>
			{confirmDialog}
		</div>
	);
}

/*
 * What a row says about an item: its dot, a short line, and whether it is busy.
 * Sites: starting… / running / stopped · used 3 h ago. Links on this machine: up or not.
 */
function itemStatus(item, { busy, pending, linkStatus }) {
	if (item.kind === "site") {
		const action = busy[item.name];
		const expect = pending[item.name];
		const waiting = Boolean(action || expect) || isBuildingProject(item.project);
		if (waiting) return { dot: "bg-warn", text: `${waitLabel(expect, action)}…`, tone: "text-warn", waiting };
		if (item.running) return { dot: "bg-ok", text: "running", tone: "text-ok" };
		const used = item.lastUsedAt ? `used ${timeAgo(item.lastUsedAt)}` : "";
		// `short`: for cards, where the grey dot already says "stopped".
		return { dot: "bg-muted/60", text: used ? `stopped · ${used}` : "stopped", short: used || "stopped", tone: "text-muted" };
	}
	const state = linkStatus[item.openId];
	if (state === "up") return { dot: "bg-ok", text: "", tone: "text-muted" };
	if (state === "down") return { dot: "bg-danger", text: "not answering", tone: "text-danger" };
	return { dot: "", text: "", tone: "text-muted" };
}

function SectionTitle({ title, icon = null, hint = "", count = 0 }) {
	return (
		<div className="mb-2 flex flex-wrap items-baseline gap-x-3 px-1">
			<h3 className="m-0 inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
				{icon}
				{title}
				{count ? <span className="font-normal text-muted/70">{count}</span> : null}
			</h3>
			{hint ? <p className="m-0 text-[12px] text-muted/80">{hint}</p> : null}
		</div>
	);
}

// A titled list of rows in one frame.
function Section({ title, icon = null, hint = "", count = 0, dashed = false, children }) {
	return (
		<section aria-label={title}>
			<SectionTitle title={title} icon={icon} hint={hint} count={count} />
			<ul
				className={`m-0 list-none divide-y divide-line overflow-hidden rounded-2xl border p-0 ${
					dashed ? "border-dashed border-line bg-panel/50" : "border-line bg-panel/90"
				}`}
			>
				{children}
			</ul>
		</section>
	);
}

// A group's rows inside "All links", under a small label when there are several groups.
// A Docker Compose project's label says so, with the whale.
function GroupRows({ name, docker = false, children }) {
	return (
		<>
			{name ? (
				<li
					className="flex items-center gap-1.5 bg-fg/[0.025] px-3.5 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-muted"
					title={docker ? `Containers of the Docker Compose project ${name}` : undefined}
				>
					{docker ? (
						<>
							<IconDocker className="h-3.5 w-3.5 text-sky-400 light:text-sky-600" />
							<span className="normal-case tracking-normal">Docker</span>
							<span className="text-muted/50">·</span>
							<span className="normal-case tracking-normal text-fg/80">{name}</span>
						</>
					) : (
						name
					)}
				</li>
			) : null}
			{children}
		</>
	);
}

// Colors for link tiles, picked by name (literal classes, so Tailwind keeps them).
const LINK_TONES = [
	"bg-blue-400/15 text-blue-300 light:bg-blue-500/15 light:text-blue-800",
	"bg-violet-400/15 text-violet-300 light:bg-violet-500/15 light:text-violet-800",
	"bg-emerald-400/15 text-emerald-300 light:bg-emerald-500/15 light:text-emerald-800",
	"bg-amber-400/15 text-amber-300 light:bg-amber-500/20 light:text-amber-800",
	"bg-rose-400/15 text-rose-300 light:bg-rose-500/15 light:text-rose-800",
	"bg-cyan-400/15 text-cyan-300 light:bg-cyan-500/15 light:text-cyan-800",
];

// The same hues as a soft gradient start for a favorite card (index matches LINK_TONES).
const LINK_WASHES = [
	"from-blue-400/[0.14] light:from-blue-500/[0.12]",
	"from-violet-400/[0.14] light:from-violet-500/[0.12]",
	"from-emerald-400/[0.14] light:from-emerald-500/[0.12]",
	"from-amber-400/[0.14] light:from-amber-500/[0.14]",
	"from-rose-400/[0.14] light:from-rose-500/[0.12]",
	"from-cyan-400/[0.14] light:from-cyan-500/[0.12]",
];

// A favorite card's wash: its site type's color, or its link tile's.
function itemWash(item) {
	if (item.kind === "site") return typeWash(item.type);
	return item.app ? typeWash(item.app) : LINK_WASHES[nameHash(item.name) % LINK_WASHES.length];
}

/*
 * A link's tile, best first: the logo of the app Docker runs behind it (Directus …), the
 * page's own icon (favicon) when it is on this machine, else two letters in a color of
 * its own. The letters show until the icon has loaded.
 */
function LinkTile({ name, url, app = "", dashed = false, large = false }) {
	if (app && typeLogo(app)) {
		return (
			<span className={`inline-flex ${dashed ? "rounded-lg outline-dashed outline-1 outline-offset-2 outline-line" : ""}`}>
				<TypeTile type={app} status={name} size={large ? "md" : "sm"} />
			</span>
		);
	}
	return <IconTile name={name} url={url} dashed={dashed} large={large} />;
}

function IconTile({ name, url, dashed, large }) {
	const src = iconSrc(url);
	const [icon, setIcon] = useState({ src: "", state: "" });
	const state = icon.src === src ? icon.state : "";
	const box = large ? "h-10 w-10 rounded-xl text-[13px]" : "h-8 w-8 rounded-lg text-[11px]";
	const outline = dashed ? "outline-dashed outline-1 outline-offset-2 outline-line" : "";
	return (
		<span
			className={`relative inline-flex items-center justify-center overflow-hidden font-display font-semibold tracking-tight ${box} ${outline} ${
				state === "ok" ? "border border-line bg-fg/[0.06] light:bg-white" : LINK_TONES[nameHash(name) % LINK_TONES.length]
			}`}
			aria-hidden
		>
			{state === "ok" ? null : linkInitials(name)}
			{src && state !== "failed" ? (
				// eslint-disable-next-line @next/next/no-img-element -- a tiny same-origin icon; next/image would only add a hop
				<img
					src={src}
					alt=""
					loading="lazy"
					decoding="async"
					onLoad={() => setIcon({ src, state: "ok" })}
					onError={() => setIcon({ src, state: "failed" })}
					className={`object-contain ${large ? "h-6 w-6" : "h-[18px] w-[18px]"} ${state === "ok" ? "" : "absolute opacity-0"}`}
				/>
			) : null}
		</span>
	);
}

// The item's picture (site type logo, or a link's letters) with its status dot on the corner.
function ItemTile({ item, status, large = false }) {
	return (
		<span className="relative shrink-0">
			{item.kind === "site" ? (
				<TypeTile type={item.type} status={status.text || "site"} size={large ? "md" : "sm"} />
			) : (
				<LinkTile name={item.name} url={item.url} app={item.app} large={large} />
			)}
			{status.dot ? (
				<span className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-panel ${status.dot}`} aria-hidden />
			) : null}
		</span>
	);
}

/*
 * Which container serves a link: "Docker wf_dev › elasticsearch-dev". `inGroup`: under its
 * project's label already, so only the container. Not running: the saved container name.
 */
function DockerTag({ docker, inGroup = false }) {
	if (!docker?.container) return null;
	const project = inGroup ? "" : docker.project;
	return (
		<span
			className="inline-flex min-w-0 items-center gap-1 rounded-md bg-sky-400/10 px-1.5 text-sky-300 light:bg-sky-500/10 light:text-sky-800"
			title={`${docker.running ? "Served by" : "Added from"} the Docker container ${docker.container}${
				docker.project ? ` (Compose project ${docker.project})` : ""
			}${docker.running ? "" : "; not running now"}`}
		>
			<IconDocker className="h-3 w-3 shrink-0" />
			<span className="truncate">
				{project ? (
					<>
						{project}
						<span className="opacity-60"> › </span>
					</>
				) : null}
				{docker.container}
			</span>
		</span>
	);
}

// The name and address; for an item that can be opened, a link covering the whole row or card.
function ItemName({ item, children = null, inGroup = false, tag = true }) {
	const content = (
		<>
			<span className={`block truncate text-[14px] font-semibold leading-5 group-hover:text-accent ${item.openable ? "text-fg" : "text-fg/70"}`}>
				{item.name}
			</span>
			<span className="flex min-w-0 items-center gap-1.5 font-mono text-[11px] leading-4 text-muted">
				<span className="truncate">{children || item.address}</span>
				{tag && item.docker ? <DockerTag docker={item.docker} inGroup={inGroup} /> : null}
			</span>
		</>
	);
	if (!item.openable) {
		return (
			<div className="min-w-0 flex-1" title={`${item.url} · start the site to open it`}>
				{content}
			</div>
		);
	}
	return (
		<a
			href={item.url}
			target="_blank"
			rel="noreferrer"
			onClick={() => markOpened(item.openId)}
			title={`Open ${item.url}`}
			className="min-w-0 flex-1 no-underline after:absolute after:inset-0 after:rounded-[inherit] after:content-['']"
		>
			{content}
		</a>
	);
}

// Site / Admin / DB for a running site, Start for a stopped one, Open for a link.
function ItemActions({ item, status, onStart }) {
	if (item.kind === "site" && !item.openable) {
		return (
			<button
				type="button"
				onClick={() => onStart(item)}
				disabled={status.waiting}
				className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-ok/50 px-2.5 text-[12px] font-semibold text-ok transition hover:bg-ok/10 disabled:opacity-50"
			>
				{status.waiting ? <Spinner className="h-3 w-3" /> : <IconPlay className="h-3 w-3" />}
				{status.waiting ? "Starting" : "Start"}
			</button>
		);
	}
	const targets = item.kind === "site" ? [{ label: "Site", url: item.url }, ...item.extras] : [{ label: "Open", url: item.url }];
	return targets.map((target) => (
		<a
			key={target.label}
			href={target.url}
			target="_blank"
			rel="noreferrer"
			onClick={() => markOpened(item.openId)}
			title={`Open ${target.url}`}
			className="inline-flex h-7 items-center gap-1 rounded-lg border border-line px-2 text-[12px] font-semibold text-fg no-underline transition hover:border-accent/50 hover:text-accent"
		>
			{target.label}
			<IconExternal className="h-3 w-3 text-muted" />
		</a>
	));
}

function StarButton({ item, onStar }) {
	return (
		<button
			type="button"
			onClick={() => onStar(item)}
			title={item.favorite ? "Remove from favorites" : "Add to favorites"}
			aria-label={item.favorite ? `Remove ${item.name} from favorites` : `Add ${item.name} to favorites`}
			aria-pressed={item.favorite}
			className={`relative z-10 shrink-0 rounded-lg p-1.5 transition ${
				item.favorite ? "text-warn hover:bg-warn/10" : "text-muted/60 hover:bg-fg/5 hover:text-warn"
			}`}
		>
			<IconStar filled={item.favorite} className="h-4 w-4" />
		</button>
	);
}

// Visible on hover and keyboard focus with a mouse; always on touch screens.
const ON_HOVER =
	"transition [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-focus-within:opacity-100 [@media(hover:hover)]:group-hover:opacity-100";

function Opens({ count }) {
	if (!count) return null;
	return (
		<span className="text-muted/80" title={`Opened ${count} time${count === 1 ? "" : "s"} from docker-env`}>
			{count} open{count === 1 ? "" : "s"}
		</span>
	);
}

function ItemRow({ item, statusOf, onStar, onStart, onEdit, onRemove, groups, onGroup, showKind = false, inGroup = false }) {
	const status = statusOf(item);
	const kind = `${item.kind}${item.group ? ` · ${item.group}` : ""}`;
	return (
		<li className="group relative flex min-w-0 items-center gap-3 px-3 py-2.5 transition hover:bg-fg/[0.035]">
			<ItemTile item={item} status={status} />
			<ItemName item={item} inGroup={inGroup}>
				{showKind ? `${kind} · ${item.address}` : null}
			</ItemName>
			<span className="hidden w-40 shrink-0 text-right font-mono text-[11px] leading-4 sm:block">
				{status.text ? <span className={`block truncate ${status.tone}`}>{status.text}</span> : null}
				<span className="block">
					<Opens count={item.opens} />
				</span>
			</span>
			<span className="relative z-10 flex w-[11rem] shrink-0 items-center justify-end gap-1">
				{item.kind === "link" ? (
					<span className={`flex items-center ${ON_HOVER}`}>
						<RowButton label="Edit" onClick={() => onEdit(item)}>
							<IconPencil />
						</RowButton>
						<RowButton label="Remove" onClick={() => onRemove(item)} danger>
							<IconTrash className="h-3.5 w-3.5" />
						</RowButton>
					</span>
				) : null}
				<ItemActions item={item} status={status} onStart={onStart} />
			</span>
			<GroupPicker item={item} groups={groups} onGroup={onGroup} className={item.group ? "" : ON_HOVER} />
			<StarButton item={item} onStar={onStar} />
		</li>
	);
}

function FavoriteCard({ item, statusOf, onStar, onStart, onEdit, groups, onGroup, first, last, onMove }) {
	const status = statusOf(item);
	return (
		<li
			className={`group relative flex min-w-0 flex-col gap-3 rounded-2xl border border-line bg-panel/90 bg-gradient-to-br via-panel/90 via-60% to-panel/90 p-3.5 transition hover:-translate-y-px hover:border-accent/40 hover:shadow-card ${itemWash(item)}`}
		>
			<div className="flex min-w-0 items-start gap-3">
				<ItemTile item={item} status={status} large />
				<ItemName item={item} tag={false} />
				<GroupPicker item={item} groups={groups} onGroup={onGroup} className={item.group ? "" : ON_HOVER} />
				<StarButton item={item} onStar={onStar} />
			</div>
			<div className="flex min-h-7 items-center gap-2">
				{item.docker ? (
					<span className="flex min-w-0 flex-1 items-center gap-1.5 font-mono text-[11px]">
						<DockerTag docker={item.docker} />
						{item.opens ? (
							<span className="shrink-0">
								<Opens count={item.opens} />
							</span>
						) : null}
					</span>
				) : (
					<span className="min-w-0 flex-1 truncate font-mono text-[11px]">
						{status.short || status.text ? <span className={status.tone}>{status.short || status.text}</span> : null}
						{(status.short || status.text) && item.opens && item.kind !== "site" ? <span className="text-muted/60"> · </span> : null}
						{item.kind === "site" ? null : <Opens count={item.opens} />}
					</span>
				)}
				<span className={`relative z-10 flex items-center ${ON_HOVER}`}>
					<RowButton label="Move earlier" onClick={() => onMove(-1)} disabled={first}>
						<IconArrow left />
					</RowButton>
					<RowButton label="Move later" onClick={() => onMove(1)} disabled={last}>
						<IconArrow />
					</RowButton>
					{item.kind === "link" ? (
						<RowButton label="Edit" onClick={() => onEdit(item)}>
							<IconPencil />
						</RowButton>
					) : null}
				</span>
				{item.kind === "site" ? (
					<span className="relative z-10 flex shrink-0 items-center gap-1">
						<ItemActions item={item} status={status} onStart={onStart} />
					</span>
				) : null}
			</div>
		</li>
	);
}

function SuggestionRow({ item, onAdd, onHide }) {
	return (
		<li className="group relative flex min-w-0 items-center gap-3 px-3 py-2.5 transition hover:bg-fg/[0.035]">
			<span className="relative shrink-0">
				<LinkTile name={item.name} url={item.url} app={item.app} dashed />
				<span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-ok ring-2 ring-panel" aria-hidden />
			</span>
			<a
				href={item.url}
				target="_blank"
				rel="noreferrer"
				title={`Open ${item.url}`}
				className="min-w-0 flex-1 no-underline after:absolute after:inset-0 after:content-['']"
			>
				<span className="block truncate text-[14px] font-semibold leading-5 text-fg group-hover:text-accent">{item.name}</span>
				<span className="flex min-w-0 items-center gap-1.5 font-mono text-[11px] leading-4 text-muted" title={item.image}>
					<span className="truncate">{shortUrl(item.url)}</span>
					<DockerTag docker={{ container: item.container, project: item.project, running: true }} />
				</span>
			</a>
			<span className="relative z-10 flex shrink-0 items-center gap-1">
				<button
					type="button"
					onClick={onAdd}
					className="inline-flex h-7 items-center gap-1 rounded-lg border border-line px-2.5 text-[12px] font-semibold text-fg hover:border-accent/50 hover:text-accent"
				>
					<IconPlus className="h-3 w-3" />
					Add
				</button>
				<button type="button" onClick={onHide} title="Stop suggesting this one" className="rounded-lg px-2 py-1 text-[12px] text-muted hover:text-fg">
					Hide
				</button>
			</span>
		</li>
	);
}

function RowButton({ label, onClick, children, disabled = false, danger = false }) {
	return (
		<button
			type="button"
			onClick={onClick}
			disabled={disabled}
			title={label}
			aria-label={label}
			className={`rounded-lg p-1.5 text-muted transition disabled:pointer-events-none disabled:opacity-30 ${
				danger ? "hover:bg-danger/10 hover:text-danger" : "hover:bg-fg/5 hover:text-fg"
			}`}
		>
			{children}
		</button>
	);
}

function IconStar({ filled = false, className = "h-4 w-4" }) {
	return (
		<svg
			viewBox="0 0 24 24"
			fill={filled ? "currentColor" : "none"}
			stroke="currentColor"
			strokeWidth="1.8"
			strokeLinejoin="round"
			className={className}
			aria-hidden="true"
		>
			<path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" />
		</svg>
	);
}

function IconSearch() {
	return (
		<svg
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.8"
			className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
			aria-hidden="true"
		>
			<circle cx="11" cy="11" r="7" />
			<path d="m20 20-3.5-3.5" />
		</svg>
	);
}

function IconArrow({ left = false }) {
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-3.5 w-3.5" aria-hidden="true">
			<path d={left ? "M19 12H5M11 6l-6 6 6 6" : "M5 12h14M13 6l6 6-6 6"} />
		</svg>
	);
}

function IconPencil() {
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-3.5 w-3.5" aria-hidden="true">
			<path d="M4 20h4L19 9l-4-4L4 16z" />
			<path d="m13.5 6.5 4 4" />
		</svg>
	);
}

// Docker's whale, simplified (stroke, like the other icons here).
function IconDocker({ className = "h-3.5 w-3.5" }) {
	return (
		<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
			<path d="M3 12h15.5c.9-1.6 2.4-2 3.5-1.6-.3 1-1 1.7-2 1.9C18.6 16.6 15 19 10 19c-4 0-6.4-2.4-7-7Z" />
			<path d="M5 12V9h3v3M8 12V9h3v3M11 12V9h3v3M8 9V6h3v3M14 12V9h3v3" />
		</svg>
	);
}

