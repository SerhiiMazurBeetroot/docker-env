---
paths:
  - ".env-core/webui/app/**"
  - ".env-core/webui/**/*.css"
  - ".env-core/webui/tailwind.config.js"
---

# Web UI design system — use what exists, don't bring a new style

The Web UI has its own look: dark grounds, neon accents, mono details. New UI must look like
the pages next to it. Copy the nearest similar component before writing new classes; when a
pattern below doesn't cover a case, find two existing examples and follow them.

## Themes

`neon` (the default, `app/lib/theme.js`), `dark`, `light`, and `auto` (dark or light, following
the OS). Each theme sets the same CSS variables in `app/globals.css` under
`html[data-theme="…"]`; `tailwind.config.js` maps them to colour names. **Anything new must work
in all three** — check them in **Settings → Appearance** (the theme picker).

## Colour tokens — the only colours to use

| Token | Use for |
| --- | --- |
| `ink` | page background; very dark insets (`bg-ink/40` for a textarea, `bg-ink/60` for code) |
| `panel` | cards and page sections (`bg-panel/90` is the usual card) |
| `raised` | inputs, nested boxes, table headers, hovered rows |
| `line` | every border and divider (`border-line`) |
| `fg` | main text; faint fills (`bg-fg/10`, `bg-fg/15`) |
| `muted` | secondary text, labels, icons at rest |
| `chip` | text in chips and small tags |
| `accent` | links, the primary button, focus, selection, "in progress" |
| `ok` / `warn` / `danger` | status: running / busy or attention / failed or destructive |
| `on-ok` / `on-warn` / `on-danger` | text on a **solid** status background |
| `c1`–`c4` | chart series only (`GlowChart tone="c1"`) |

- Tints and borders come from the token with an opacity: a status pill is `bg-ok/12 text-ok`, a
  danger button `border-danger/50 bg-danger/15 text-danger hover:bg-danger/25`.
- **No hex, `rgb()` or Tailwind palette colours** (`red-500`, `white`, `slate-400`) in
  components. The existing exceptions are fixed colours on purpose: the switch knob
  (`bg-white`), type logos (`lib/typeLogos.js`), theme swatches in `ThemePicker.js`, and the
  brand mark (`LiveLogo.js`, its keyframes in `globals.css`).
- If a palette colour is unavoidable (a third-party brand, e.g. Docker blue), give it a darker
  shade for the light theme with the `light:` variant: `text-sky-400 light:text-sky-600`.
- A new token goes into **all three** theme blocks in `globals.css` (and `html:not([data-theme])`)
  and into `tailwind.config.js`; light-theme status colours must keep 4.5:1 contrast on white
  and on their own `/15` tint (see the comment there).

## Type

- `font-sans` (Plus Jakarta Sans) for everything by default
- `font-display` (Chakra Petch) only for page titles and the brand — `PageHeader` already does it
- `font-mono` (JetBrains Mono) for domains, paths, versions, ports, commands, log lines, eyebrows
- Sizes are small and mostly in pixels: `text-[12px]` and `text-sm` for body, `text-[13px]` for
  dialog text, `text-[11px]`/`text-xs` for secondary lines. Larger sizes only in headers.
- Eyebrow label (small caps over a title or a group):
  `font-mono text-[10px] uppercase tracking-[0.12em] text-muted`

## Shapes and surfaces

| Element | Classes |
| --- | --- |
| card / page section | `rounded-2xl border border-line bg-panel/90` |
| box inside a card | `rounded-xl border border-line bg-panel` or `bg-raised` |
| text input | `h-9 w-full rounded-xl border border-line bg-raised px-3 text-sm outline-none focus:border-accent/50` |
| select | same as input with `pl-3 pr-8` (the chevron is global CSS) |
| button | `h-9 rounded-lg`; small card buttons via `CardButton` |
| pill, LED, avatar | `rounded-full` (status dot: the `.led` class) |

## Shared components — use these, don't rebuild them

All in `app/components/ui/` unless noted.

| Need | Use |
| --- | --- |
| any modal | `Dialog` + `DialogFooter` |
| "are you sure?" | `useConfirm()` / `ConfirmDialog` — never `window.confirm` |
| dialog buttons | `BUTTON_PRIMARY`, `BUTTON_DANGER`, `BUTTON_CANCEL` (exported from `Dialog.js`) |
| card / site action (Start, Stop, Restore …) | `CardButton` (`tone="start"`/`"stop"`, `iconOnly` keeps the label as tooltip and name) |
| page frame and width | `PageMain` from `layout/AppShell.js`: `width="page"` (System, Settings, Updates, Docs) or `"wide"` (Sites, a site page) — never a `max-w-*` on a page's own `<main>` |
| page title block | `PageHeader` (eyebrow, title, badge, right-side children) |
| page with sections | `SectionMenu` inside `SectionLayout` (list on desktop, scrolling tabs on phones) |
| loading | `Skeleton`, or `ProjectSkeleton` — same shape as the content |
| a busy button | `Spinner` from `Icons.js` in the button, button disabled, label kept |
| last failure on a card | `ErrorHint` (icon + tooltip; keeps the card height) |
| service status | `StatusBadge`; site status colours: `STATUS_TEXT` / `STRIPE` in `dashboard/card/parts.js` |
| icons | `Icons.js` — add new ones there: `currentColor`, `aria-hidden`, size by `className` |
| dropdown closing | `useDismiss` (outside click + Escape) |
| developer-only item | `DevBadge` |
| sparkline | `GlowChart` with a `c1`–`c4` tone |
| "3 days ago" text | `useMinuteClock` (no `Date.now()` while rendering) |

## States every view needs

- **Loading** — a skeleton of the same shape, so nothing jumps when data arrives
- **Empty** — one short muted line ("No sites match this filter."), and the action that fills
  it if there is one
- **Error** — the CLI's message in `danger`, without changing the layout height (`ErrorHint`
  on cards); never a raw stack trace
- **Busy** — the control disabled with a `Spinner`; long jobs show their log output
- **Disabled** — `disabled:opacity-50`, plus a `title` saying why when it isn't obvious

## Motion

Only the motion that already exists: `animate-pulsedot` for a live status, `.progress-slide`
for unknown-length progress, `Spinner`, and the logo. Every new animation is added to the
`prefers-reduced-motion` block at the end of `globals.css`. Glows (`.neon-glow`, `.led-on`,
`.text-glow`) belong to the neon theme — don't add new ones elsewhere.

## Focus and keyboard

- Inputs show focus with `focus:border-accent/50`
- Never put `outline-none` on a button or link without a `focus-visible:` replacement
  (`focus-visible:ring-2 focus-visible:ring-accent/50`)
- Icon-only buttons need an accessible name (`aria-label`, or `CardButton iconOnly`)

## Words

Short, plain labels; actions are verbs ("Start", "Back up", "Delete"). Use the same names as the
terminal menu and the docs (`.env-core/docs/`) — a feature is called the same thing everywhere.

## Known gaps (fix when you touch them, don't copy)

- `Spinner` (`animate-spin`) and `Skeleton` (`animate-pulse`) are not in the
  `prefers-reduced-motion` block
- Buttons rely on the browser's default focus outline; there is almost no `focus-visible`
  styling yet
