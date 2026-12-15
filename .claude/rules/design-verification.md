---
paths:
  - ".env-core/webui/app/**"
  - ".env-core/webui/**/*.css"
  - ".env-core/webui/tailwind.config.js"
---

# Design verification — a UI change is confirmed by numbers, never by a screenshot

## The rule

A change to markup, layout or styling in the Web UI is unverified until you have read real
numbers off the rendered page. Open it in the browser (http://127.0.0.1:7777, signed in; Develop
mode so edits show without a rebuild) and measure:

```js
// what it actually rendered at
document.querySelector('<selector>').getBoundingClientRect()
// the constraint that produced it
getComputedStyle(document.querySelector('<ancestor>')).maxWidth
// anything hanging off the right edge (popups, menus, toasts)
[...document.querySelectorAll('body *')]
  .filter(el => el.getBoundingClientRect().right > innerWidth + 1)
```

Report measured against expected — e.g. `popup right 412px, viewport 375px (expected ≤ 375)` —
not "looks right". A screenshot is supporting evidence next to a number, never the verdict.

## Measure at three viewports

1440 (desktop) / 768 (tablet) / 375 (phone). The phone layout has its own header and sidebar
behaviour — desktop numbers say nothing about it. The UI defaults to the neon theme; check dark and
light too when colours change (see `webui-design.md`).

## Checklist for a Web UI change

- **Overflow on phones** — popups, dropdowns, error bubbles and the palette stay inside the
  viewport at 375 (this has regressed before)
- **Dialogs** — use the shared `Dialog`: Escape closes, focus stays inside, focus returns to
  the opener; no browser `confirm()`
- **Keyboard** — the new control is reachable with Tab and works with Enter / Space; ⌘K palette
  still opens it if it is a command
- **Landmarks / labels** — new pages have a `main` landmark; icon-only buttons have a label
- **Console clean** — no errors or failed `/api/*` requests on load and after the main
  interaction
- **Smoke tests** — `npm run test:e2e` (only looks, never changes a site); add a spec in
  `.env-core/webui/e2e/` for a new page or dialog

## Who gives the verdict

Whoever made the change measures it to confirm it does what was intended. For anything beyond a
small fix, the final visual check comes from a separate read-only pass (a fresh subagent that
did not write the code) — judging your own rendered output is the failure this rule works around.
