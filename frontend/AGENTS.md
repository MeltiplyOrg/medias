# Frontend rules

Applies to every change under `frontend/` (`app/`, `public/`, `shared/`). Read this file before any frontend work and follow it; the root [`AGENTS.md`](../AGENTS.md) still applies. Rules that lint already enforces are summarised here so they are not re-litigated in review — never weaken them, fix the code instead.

## Design direction

- **Minimal.** One entry point per action (plus the dashed `@medias/ui/create-slot` that ends a list or grid the user can add to), a few clicks to anything, and no text or button that repeats what the breadcrumb, sidebar, or toolbar already says. When a change adds UI, say what it replaces.
- **Consistent across routes.** A layout or interaction change asked for on one page applies to every page that shares the pattern.
- **Phones are a designed view.** Follow the [responsive strategy](https://www.itsbatu.com/skills/responsive-strategy/): breakpoints come from content, components ask their container, nothing scrolls sideways at 320 px, touch targets are 44 px, hover styles sit inside `(hover: hover)` (`lint/public-homepage.test.mjs`), and reshaping never hides what people came for.
- **Decoration is rare.** A page gets one ambient showpiece, placed where there is no content to compete with (the landing footer wordmark); no textures or text effects behind or over content. The landing walkthrough is the one staged exception: picture tiles sit around its frame, never over it.
- **Monochrome until it means something.** Ink and greys by default. Colour is for red leaving or removing (`danger` Button variant and menu item tone, sign out included, `lint/danger-actions.test.mjs`), green and red gains and losses, publication status and warnings, provider marks, links and selection (accent), and chart shades of the accent. Navigation, settings sections, headings, list bullets and feature tiles carry no hue, and no glow, rainbow or icon box decorates a control (`lint/colour-restraint.test.mjs`); the one exception is the moving `shader-outline` ring around the lone island action. An icon earns its place by replacing or disambiguating text; a list of titled rows needs none.
- **Springs, no snaps.** Selection glides, shapes morph smoothly with little overshoot, and bounce belongs to pointer response. Sidebar icons never move when it collapses.
- **Shared layouts, not page markup.** Grouped content is a `SectionCard` (with `SettingList` or `FieldList`); a screen outside the workspace shell is `StandalonePage` and usually `StandalonePanel`.
- **Nothing flashes.** A skeleton is for the first load; a refiltered list keeps its rows, dimmed and `inert`, until the new ones arrive. Edge panels slide in solid, never faded over the page.
- **Press never repaints a card.** A card-sized hit area is `Button variant="bare"`; hover may change its border or lift it.
- **Ink pills act, the accent marks.** Buttons are pills with an ink primary, as on the landing page; the accent is for selection, links, status, and charts.
- **Time is a line, counts are bars.** A measurement plotted over time is `@medias/ui/line-chart` (a `sparkline` inside a card); how many events fell in each window, as on Logs, is `@medias/ui/bar-chart`.
- **One dialog shape.** A centre dialog is one surface: fields sit in `CenterDialogBody` with no card inside the panel, over a light scrim without blur, and it grows out of the control that opened it (CSS transitions, `lint/popup-motion.test.mjs`). A searchable list of choices is `@medias/ui/command` in a `placement="top"` dialog so the field never moves. A screen outside the workspace takes its panel from `StandalonePanel`, never its own (`lint/shared-panels.test.mjs`).
- **Neighbouring popups are one panel.** Toolbar buttons that sit together open a single `@medias/ui/morph-popover`, which reshapes from one to the next instead of closing and reopening (`lint/structural-contracts.test.mjs`).
- **A post is shown as media, not as a task.** Its state is the `@medias/ui/journey` progress line and its content is `PostMockup` for the selected channel; no label–value list.
- **A list you can add to ends in an empty card.** `CreateSlot` (dashed; `row` under a list, `tile` in a grid, `pill` after tabs) is the last item, shown only to people who may create, and stands in for a "nothing yet" line (`lint/structural-contracts.test.mjs`).
- **Page actions live in the bottom island.** `IslandAction` inside `PageIsland`: Create post by default, a page control where the page has a better one (Analytics range), and destructive confirmations. Paging is never drawn under it: `Pager` and `LoadMore` (`components/layout/pager`) add their arrows to the island once the end of the list is in view, the action holds still while they are there, and a scroll area clears the island with `pb-island` and no more (`lint/structural-contracts.test.mjs`).

## Non-negotiables for every component

1. **Extend ui-sdk.** Every interactive component extends a `@ui-sdk/*` primitive (`@ui-sdk/react`, `@ui-sdk/core`), wrapped in `frontend/shared/`. Never import `@ui-sdk/*`, Radix, or React Aria directly from app/public/feature code, and never hand-roll a parallel primitive or raw interactive element. Non-interactive components compose shared ui-sdk-based components and tokens.
2. **Rich motion, with a reduced-motion variant.** Every animated component ships both variants, selected from the system preference only (no new motion mode or preference layer):
   - Default: shared motion recipes — Motion, `playEffect`/`revealEffect`/`disclosureEffect`/`morphHeightEffect` from `@medias/ui/effects`, and the easing/duration tokens in `motion.css`.
   - Reduced: via `useReducedMotionPreference()` (React) or `prefersReducedMotion()` (non-React/Astro scripts) — travel, looping, and blur animation become instant or a plain crossfade (the `TRAVEL_SPRING`/`NO_TRAVEL` split in `sliding-highlight` is the pattern). Meaning, position, and state must never depend on motion playing.
3. **Consistent.** Same props, variants, states (hover, focus-visible, active, disabled, loading, empty, error), keyboard/ARIA behaviour, spacing, and control heights (from `tokens.css`) in both palettes, on desktop and coarse pointers. Extend an existing variant in the shared component instead of a one-off `className` override or page-specific override.
4. **Shared.** Reusable components live once in `@medias/ui` (`frontend/shared/`) and are consumed by app and public site alike. Feature components compose shared components; they never clone them, and there is no page-specific CSS system. Clean cutover only — no compatibility shims or deprecated wrappers.
5. **Third-party code: fully free licence, no watermark.** Component code from outside this repo may be adopted only when the exact source taken is under a fully free licence — verified per component from its own LICENSE file, never from marketing claims: no payment (no paid tier needed for that item), commercial use permitted, modification permitted, publish/distribute as part of this product (including in this repo) permitted, no non-commercial or field-of-use restriction, and the adapted component renders no watermark, brand mark, or credit badge in the product UI. MIT, Apache-2.0, BSD, ISC, MPL-2.0, Unlicense/CC0, and similar all qualify on licence terms; MIT + Commons Clause qualifies for embed-and-adapt use inside Medias, but the components themselves must never be sold, extracted, or redistributed standalone or as a bundle/port, and its tools must never be offered as a hosted service. A proprietary "free to use in your project" licence that bars redistributing the source fails "fully free" however gratis it is in an end product, as do paid tiers (Pro components, blocks, templates, tools, presets) and non-commercial terms unless that exact item sits in the library's fully-free source. Credit lives in code only, as a licence header on the adapted file (allowed per root rules); never in rendered UI. Adopted code is still rewritten into the shared patterns above — ui-sdk-based where interactive, with the reduced-motion variant — the licence never waives rules 1–4.

What is already in use, and which external libraries have been assessed for adoption (licence read from each project's own LICENSE/licence page), are tracked in [`external-component-libraries.md`](./external-component-libraries.md). Consult it — after `@medias/ui` itself — before creating any new component, effect, icon, or animation, and record any newly checked or adopted library there in the same change.

## Where components live

- `frontend/shared/src/components/ui/` — canonical controls (button, input, select, dialogs, toast, `MeasuredSkeleton`, …) wrapping ui-sdk primitives. The only two dialogs are `center-dialog` and `side-dialog`; a full-screen stage with no panel of its own (the Calendar fan ring) is `CenterStageContent` inside `center-dialog`. Every action that destroys or revokes something confirms in `DynamicIslandConfirm` (`dynamic-island-confirm`), used through the app's `IslandConfirm`; there is no centred alert dialog.
- `frontend/shared/src/components/atoms/` and `primitives/` — small shared building blocks and hooks (e.g. `sliding-highlight`, `use-reduced-motion`); `public/` — Astro-facing shared components (e.g. `BrandMark`). Theme, toast, icons, fonts, and CSS tokens live as flat modules at the `shared/` root.
- `frontend/app/src/components/<domain>/` — app feature compositions, with their hooks/state/tests co-located. The retired app `ui/`, `atoms/`, and `primitives/` dirs take no new files (sanctioned exceptions: `platform-icon`, `sidebar-nav`, `top-toolbar-button`).
- `frontend/public/src/components/` — public-site/docs components (Astro + React islands), composing shared components rather than re-implementing them.

Adding a shared component: put it in the correct tier above with a unique kebab-case basename (one owner per flat `@medias/ui/<basename>` namespace), add its export to [`shared/package.json`](./shared/package.json), and add its stem to `CANONICAL_FLAT_OWNERS` in [`lint/ui-contract-lib.mjs`](../lint/ui-contract-lib.mjs) when it becomes a canonical name other surfaces must import instead of clone.

Every shared component is consumed by flat subpath (`@medias/ui/button`, `@medias/ui/toast`, `@medias/ui/tokens.css`) — no barrel exports, no deep `@medias/ui/src/...` imports, no relative imports across frontend workspaces.

## UI preview data

The preview answers like the API: a filter narrows by the same key the Worker uses (Brand Profile and account filters match channel accounts, not platforms), and parts add up to the whole. A preview-only shortcut shows up as a product bug, so cover each filter in `src/preview/`.

## Hard bans (lint-enforced)

Enforced in [`vite.config.ts`](../vite.config.ts), [`lint/boundaries-plugin.mjs`](../lint/boundaries-plugin.mjs), and [`lint/astro-ui-contract.mjs`](../lint/astro-ui-contract.mjs) (run by `bun run lint`); tests in `frontend/app/eslint-boundaries.test.ts`. Do not work around or disable them:

- Raw `<button>`, `<input>`, `<select>`, `<textarea>` (including `motion.`/`styled.` wrappers) outside `frontend/shared/` (devbox and tests exempt) — use the `@medias/ui` component.
- Canonical-name clones of shared components anywhere outside `frontend/shared/`.
- An exported app component that no production code references (`lint/orphan-components.test.mjs`) — delete it with its tests.
- A `ghost` `Button` that paints a card surface (`boundaries/no-tinted-card-button`) — use `variant="bare"`.
- Raw Tailwind palette colours and `platform-*` colour utilities (semantic tokens only; `PlatformIcon` is the sole provider-colour owner), arbitrary values, inline styles, and dynamic/non-static classes in feature code.
- Hand-built loading placeholders — render `MeasuredSkeleton` from `@medias/ui/measured-skeleton` (only it may import `skullet`); `@medias/ui/skeleton` is retired.
- Parallel subsystems: toast libraries (use `@medias/ui/toast`), `alert()`, direct `navigator.clipboard` (use `@medias/ui/copy-text`), non-Lucide product icons.

## Definition of done

- ui-sdk-based, with the reduced-motion variant exercised (emulate `prefers-reduced-motion: reduce`), and all interaction states checked in both palettes at desktop and phone widths. Passing lint or a build alone does not prove the UI — inspect screenshots (capture to `/tmp/`, never commit media).
- Before each commit, run the tests for the files touched — a fast feedback loop defers the full suite, not these.
- Removing, moving, or renaming UI reaches beyond the file: search tests, e2e specs, and public guides for the old label and role, delete the component it replaces, and run `bun run test i18n.catalog` when a string is added.
- Tests and expectations hold in any time zone; CI runs UTC, developer machines do not.
- Tests co-located and updated; add an isolated visual sample (`*-sample.tsx` / ui-preview) when a component needs one.
- `check` is not all of CI. Before calling a branch green, also run the root `audit:rules`, `audit:deps`, `audit:new:code` and `audit:new:slop` scripts, and the browser specs in `app/e2e/` that touch the changed screens — a moved button or a new heading breaks them without failing any unit test.
- Never raise a test or hook timeout to make a suite pass; find what got slow.
- `bun run --filter frontend-app check` passes; also `bun run --filter frontend-public check` when `frontend/public/` or shared Astro/CSS is touched, and `bun run lint` for boundary changes.
- Public guides updated when controls, labels, navigation, or workflow entry points move.
- Any third-party-derived component: fully-free licence verified against the source's LICENSE file, licence header with credit in the code, and the rendered UI checked (screenshot) for watermarks or brand remnants.
- External libraries checked or adopted are recorded in [`external-component-libraries.md`](./external-component-libraries.md) with licence, verdict, and boundaries.
