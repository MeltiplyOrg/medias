# Frontend rules

Applies to every change under `frontend/` (`app/`, `public/`, `shared/`). Read this file before any frontend work and follow it; the root [`AGENTS.md`](../AGENTS.md) still applies. Rules that lint already enforces are summarised here so they are not re-litigated in review — never weaken them, fix the code instead.

## Non-negotiables for every component

1. **Extend ui-sdk.** Every interactive component extends a `@ui-sdk/*` primitive (`@ui-sdk/react`, `@ui-sdk/core`), wrapped in `frontend/shared/`. Never import `@ui-sdk/*`, Radix, or React Aria directly from app/public/feature code, and never hand-roll a parallel primitive or raw interactive element. Non-interactive components compose shared ui-sdk-based components and tokens.
2. **Rich motion, with a reduced-motion variant.** Every animated component ships both variants, selected from the system preference only (no new motion mode or preference layer):
   - Default: shared motion recipes — Motion, `playEffect`/`revealEffect`/`disclosureEffect`/`morphHeightEffect` from `@medias/ui/effects`, and the easing/duration tokens in `motion.css`.
   - Reduced: via `useReducedMotionPreference()` (React) or `prefersReducedMotion()` (non-React/Astro scripts) — travel, looping, and blur animation become instant or a plain crossfade (the `TRAVEL_SPRING`/`NO_TRAVEL` split in `sliding-highlight` is the pattern). Meaning, position, and state must never depend on motion playing.
3. **Consistent.** Same props, variants, states (hover, focus-visible, active, disabled, loading, empty, error), keyboard/ARIA behaviour, spacing, and control heights (from `tokens.css`) in both palettes, on desktop and coarse pointers. Extend an existing variant in the shared component instead of a one-off `className` override or page-specific override.
4. **Shared.** Reusable components live once in `@medias/ui` (`frontend/shared/`) and are consumed by app and public site alike. Feature components compose shared components; they never clone them, and there is no page-specific CSS system. Clean cutover only — no compatibility shims or deprecated wrappers.
5. **Third-party code: fully free licence, no watermark.** Component code from outside this repo may be adopted only when the exact source taken is under a fully free licence — verified per component from its own LICENSE file, never from marketing claims: no payment (no paid tier needed for that item), commercial use permitted, modification permitted, publish/distribute as part of this product (including in this repo) permitted, no non-commercial or field-of-use restriction, and the adapted component renders no watermark, brand mark, or credit badge in the product UI. MIT, Apache-2.0, BSD, ISC, MPL-2.0, Unlicense/CC0, and similar all qualify on licence terms; MIT + Commons Clause qualifies for embed-and-adapt use inside Medias, but the components themselves must never be sold, extracted, or redistributed standalone or as a bundle/port, and its tools must never be offered as a hosted service. A proprietary "free to use in your project" licence that bars redistributing the source fails "fully free" however gratis it is in an end product, as do paid tiers (Pro components, blocks, templates, tools, presets) and non-commercial terms unless that exact item sits in the library's fully-free source. Credit lives in code only, as a licence header on the adapted file (allowed per root rules); never in rendered UI. Adopted code is still rewritten into the shared patterns above — ui-sdk-based where interactive, with the reduced-motion variant — the licence never waives rules 1–4.

Assessed for the rework (license read from each project's own LICENSE/licence page):

| Source                                                 | Licence                        | Verdict                                                                                                                                                                                                                                                 |
| ------------------------------------------------------ | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Motion Primitives (`ibelick/motion-primitives`)        | MIT                            | Adoptable from the repo. Motion-Primitives Pro (paid) excluded.                                                                                                                                                                                         |
| Cult UI (`nolly-studio/cult-ui`)                       | MIT                            | Adoptable from the repo/registry. Paid AI SDK Agents product excluded.                                                                                                                                                                                  |
| Libraries.dev (nine npm libraries, e.g. `border-beam`) | MIT per package                | Adoptable per package — verify the package's npm `license` field. The three on-device models (Magnetic UI, voice position, mood recognition) are personal/non-commercial and Pro Studio presets are paid: excluded (not fully free).                    |
| React Bits (`DavidHDev/react-bits`)                    | MIT + Commons Clause v1.0      | Adoptable embedded/adapted in Medias; never sold or redistributed as standalone components/bundle/port, tools never offered as a hosted service. React Bits Pro is paid: excluded. Do not hotlink `reactbits.dev` demo assets — self-host or drop them. |
| Animate UI (`imskyleen/animate-ui`)                    | MIT + Commons Clause           | Adoptable embedded/adapted in Medias; never sold or redistributed in original form standalone or as a bundle.                                                                                                                                           |
| Aceternity UI                                          | Proprietary Aceternity License | Excluded — not fully free (free components are gratis in an end product but source redistribution is barred, which publishing this repo would breach; All-Access blocks/templates are paid).                                                            |

## Where components live

- `frontend/shared/src/components/ui/` — canonical controls (button, input, select, dialogs, toast, `MeasuredSkeleton`, …) wrapping ui-sdk primitives. The only two dialogs are `center-dialog` (+ `center-alert-dialog`) and `side-dialog`.
- `frontend/shared/src/components/atoms/` and `primitives/` — small shared building blocks and hooks (e.g. `sliding-highlight`, `use-reduced-motion`); `public/` — Astro-facing shared components (e.g. `BrandMark`). Theme, toast, icons, fonts, and CSS tokens live as flat modules at the `shared/` root.
- `frontend/app/src/components/<domain>/` — app feature compositions, with their hooks/state/tests co-located. The retired app `ui/`, `atoms/`, and `primitives/` dirs take no new files (sanctioned exceptions: `platform-icon`, `sidebar-nav`, `top-toolbar-button`).
- `frontend/public/src/components/` — public-site/docs components (Astro + React islands), composing shared components rather than re-implementing them.

Adding a shared component: put it in the correct tier above with a unique kebab-case basename (one owner per flat `@medias/ui/<basename>` namespace), add its export to [`shared/package.json`](./shared/package.json), and add its stem to `CANONICAL_FLAT_OWNERS` in [`lint/ui-contract-lib.mjs`](../lint/ui-contract-lib.mjs) when it becomes a canonical name other surfaces must import instead of clone.

Every shared component is consumed by flat subpath (`@medias/ui/button`, `@medias/ui/toast`, `@medias/ui/tokens.css`) — no barrel exports, no deep `@medias/ui/src/...` imports, no relative imports across frontend workspaces.

## Hard bans (lint-enforced)

Enforced in [`vite.config.ts`](../vite.config.ts), [`lint/boundaries-plugin.mjs`](../lint/boundaries-plugin.mjs), and [`lint/astro-ui-contract.mjs`](../lint/astro-ui-contract.mjs) (run by `bun run lint`); tests in `frontend/app/eslint-boundaries.test.ts`. Do not work around or disable them:

- Raw `<button>`, `<input>`, `<select>`, `<textarea>` (including `motion.`/`styled.` wrappers) outside `frontend/shared/` (devbox and tests exempt) — use the `@medias/ui` component.
- Canonical-name clones of shared components anywhere outside `frontend/shared/`.
- Raw Tailwind palette colours and `platform-*` colour utilities (semantic tokens only; `PlatformIcon` is the sole provider-colour owner), arbitrary values, inline styles, and dynamic/non-static classes in feature code.
- Hand-built loading placeholders — render `MeasuredSkeleton` from `@medias/ui/measured-skeleton` (only it may import `skullet`); `@medias/ui/skeleton` is retired.
- Parallel subsystems: toast libraries (use `@medias/ui/toast`), `alert()`, direct `navigator.clipboard` (use `@medias/ui/copy-text`), non-Lucide product icons.

## Definition of done

- ui-sdk-based, with the reduced-motion variant exercised (emulate `prefers-reduced-motion: reduce`), and all interaction states checked in both palettes at desktop and phone widths. Passing lint or a build alone does not prove the UI — inspect screenshots (capture to `/tmp/`, never commit media).
- Tests co-located and updated; add an isolated visual sample (`*-sample.tsx` / ui-preview) when a component needs one.
- `bun run --filter frontend-app check` passes; also `bun run --filter frontend-public check` when `frontend/public/` or shared Astro/CSS is touched, and `bun run lint` for boundary changes.
- Public guides updated when controls, labels, navigation, or workflow entry points move.
- Any third-party-derived component: fully-free licence verified against the source's LICENSE file, licence header with credit in the code, and the rendered UI checked (screenshot) for watermarks or brand remnants.
