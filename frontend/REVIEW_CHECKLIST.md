# Frontend rework review

The rework is done only when every row below is ticked by the reviewer. Nobody else ticks a box.

**Ticking a row means** it looks right in light, dark and at phone width, and its motion feels right. If it does not, leave it open and write what is wrong under it.

- App (mock data): `https://worker-1.tailc861a9.ts.net:3000`
- Public site: `https://worker-1.tailc861a9.ts.net:4321`
- Theme: account menu at the bottom of the sidebar → Theme.
- Scenarios: add `?previewScenario=<name>` and reload. It stays while you move inside the app.
- Refreshing resets any change you made.

**Status**

- `new`: layout or structure was rebuilt on this branch.
- `inherits`: picks up the new colours and controls, but its own layout was not rebuilt. Look hardest at these.
- `untouched`: not part of the rework.

## 1. Shell, on every workspace page

- [ ] **Sidebar** · any page · `new`
- [ ] **Sidebar collapsed**, icons must not move · collapse control at the top of the sidebar · `new`
- [ ] **Brand Profile folders** with channels as children; open, close, select · `/posts` · `new`
- [ ] **Workspace switcher** · top of the sidebar · `new`
- [ ] **Account menu** and theme choice · bottom of the sidebar · `new`
- [ ] **Help menu** · sidebar · `new`
- [ ] **Breadcrumb** and Brand Profile crumb menu · top bar · `new`
- [ ] **Search** (Ctrl K): empty, results, nothing found · any page · `new`
- [ ] **Bottom island**: Create post, magnetic pull, morph between pages · any page · `new`
- [ ] **Island confirm** for destructive actions · delete any post · `new`
- [ ] **Toasts** · copy a Channel ID on `/channels` · `inherits`
- [ ] **Cookie banner** and preferences · private window · `inherits`
- [ ] **Phone navigation menu** · phone width, menu button · `new`

## 2. Posts

- [ ] **Grid**, the default · `/posts` · `new`
- [ ] **Grid size** plus and minus · `/posts` · `new`
- [ ] **Table** · view switch → Table · `new`
- [ ] **Calendar, month** · view switch → Calendar · `new`
- [ ] **Calendar fan ring**: a day with many posts · Calendar → busy day · `new`
- [ ] **Calendar, week and day** · Calendar controls · `inherits`
- [ ] **Filter & Sort** menu: status, platform, date, group, sort, columns · `/posts` · `new`
- [ ] **Drafts only** · `/posts?status=draft` · `new`
- [ ] **Bulk selection** bar · select several posts · `new`
- [ ] **Post drawer** · click a post · `new`
- [ ] **Post drawer, analytics**: metrics pick what the line chart shows · drawer of “Community dispatch · 01” · `new`
- [ ] **Reschedule, retry, cancel pending** · drawer of a scheduled or failed post · `inherits`
- [ ] **Delete post / delete draft** · drawer → delete · `new`
- [ ] **Media preview** · click an attachment in the drawer · `inherits`
- [ ] **Empty** · `/posts?previewScenario=empty` · `new`
- [ ] **Loading skeleton** · `/posts?previewScenario=loading` · `new`
- [ ] **Failed publications** · `/posts?previewScenario=publication-failed` · `new`
- [ ] **Error** · `/posts?previewScenario=permission-denied` · `inherits`
- [ ] **Service unavailable** banner · `/posts?previewScenario=server-error` · `inherits`
- [ ] **Read-only member** (no Create post) · `/posts?previewScenario=viewer` · `new`

## 3. Composer

Open with Create post in the island.

- [ ] **Drawer**: caption, channels, attachments, publishing bar · `new`
- [ ] **Channel tabs** and per-channel captions · pick several channels · `inherits`
- [ ] **Island preview** per platform: check every dark logo and the border radius · `new`
- [ ] **Publishing: Draft, Now, Schedule, Queue** · `inherits`
- [ ] **Date and time pickers** · Schedule · `inherits`
- [ ] **Queue picker** · Queue · `inherits`
- [ ] **Instagram settings** · pick an Instagram channel · `inherits`
- [ ] **Facebook settings** · pick a Facebook channel · `inherits`
- [ ] **TikTok settings** and disclosure · pick a TikTok channel · `inherits`
- [ ] **YouTube settings** · pick a YouTube channel · `inherits`
- [ ] **Threads settings**, ranges and account options · pick a Threads channel · `inherits`
- [ ] **Attachments**: uploading, failed, duplicate · add files · `inherits`
- [ ] **Validation errors** · `/posts?previewScenario=validation-error`, then publish · `inherits`
- [ ] **Leave with unsaved draft** · type, then close · `new`

## 4. Analytics

- [ ] **Overview**: metric cards, gauge, heatmap · `/analytics` · `new`
- [ ] **Line charts**: views by date, follower evolution, posts over time; hover, arrow keys, pick a platform · `/analytics`, then click a metric card · `new`
- [ ] **Breakdown** by platform · `/analytics` → Breakdown · `new`
- [ ] **Top posts** table · `/analytics` → Posts · `new`
- [ ] **Metric drawer** · click a metric card · `new`
- [ ] **Filter** and Brand Profile switching · `new`
- [ ] **Date range** in the island · `new`
- [ ] **About these numbers** · `/analytics` · `inherits`
- [ ] **Empty** · `/analytics?previewScenario=empty` · `new`
- [ ] **Loading** · `/analytics?previewScenario=loading` · `new`

## 5. Channels

- [ ] **Accounts table** · `/channels` · `new`
- [ ] **Brand Profiles** tab · `/channels` → Brand Profiles · `new`
- [ ] **Channel settings** dialog · row actions · `new`
- [ ] **Disconnect** confirm · row actions → Disconnect · `new`
- [ ] **Add account** dialog and platform search · `new`
- [ ] **Create / edit Brand Profile** dialog · `new`
- [ ] **Colour honeycomb** and symbol input · inside that dialog · `new`
- [ ] **Delete Brand Profile** confirm · inside that dialog · `new`
- [ ] **Reconnect required / Expired** · `/channels?previewScenario=channel-expired` · `inherits`
- [ ] **Empty** · `/channels?previewScenario=empty` · `inherits`
- [ ] **Choose account after provider sign-in** · [/channels/connect](https://worker-1.tailc861a9.ts.net:3000/channels/connect?selection_id=select_session_alpha_1234567890&provider=facebook) · `new`

## 6. Queues

- [ ] **Queue list and calendar** · `/queues` · `new`
- [ ] **One queue** · click a queue · `new`
- [ ] **Create / edit queue** dialog, weekly slots, time zone · `new`
- [ ] **Delete queue** and **remove from queue** confirms · `new`
- [ ] **Empty** · `/queues?previewScenario=empty` · `inherits`

## 7. Settings

- [ ] **Section list** and switching · `/settings` · `new`
- [ ] **Appearance** · `/settings?section=appearance` · `new`
- [ ] **Language**, then spot-check two other languages · `/settings?section=language` · `new`
- [ ] **Publishing** · `/settings?section=publishing` · `new`
- [ ] **Account** · `/settings?section=account` · `new`
- [ ] **Privacy** · `/settings?section=privacy` · `inherits`
- [ ] **Security** · `/settings?section=security` · `inherits`
- [ ] **Two-factor setup, backup codes, disable** · Security · `inherits`
- [ ] **API keys**: list, create, reveal once, revoke · Security · `inherits`
- [ ] **Your data**: export, delete, deletion progress · `/settings?section=data` · `inherits`
- [ ] **Members**: table, role, suspend, remove · `/settings?section=administration` · `inherits`
- [ ] **Invite a member** dialog · Members · `new`
- [ ] **Workspace**: rename, seats · Administration → Workspace · `inherits`
- [ ] **Transfer ownership** and **delete account** dialogs · Administration → Workspace · `new`
- [ ] **Audit** table · Administration → Audit · `inherits`
- [ ] **Runtime** and dead letters · Administration → Runtime · `inherits`
- [ ] **Billing section** · `/settings?section=billing` · `new`
- [ ] **Billing page** · `/settings/billing` · `inherits`

## 8. Outside the workspace

- [ ] **Sign in** · `/sign-in?previewScenario=signed-out` · `inherits`
- [ ] **Forgot password** and resend verification · from Sign in · `inherits`
- [ ] **Two-factor code** and backup code · `/sign-in?previewScenario=two-factor`, sign in with anything · `inherits`
- [ ] **Owner setup** (first run) · `/sign-in?previewScenario=first-run` · `inherits`
- [ ] **Onboarding wizard**, every step · create the owner on the page above · `inherits`
- [ ] **Invitation, new person** · `/invitations/accept?token=preview-invitation&previewScenario=signed-out` · `inherits`
- [ ] **Invitation, signed in** · `/invitations/accept?token=preview-invitation` · `inherits`
- [ ] **Device approval**: code entry, review, done · `/device` · `new`
- [ ] **Impersonate**, expired link · `/impersonate` · `inherits`
- [ ] **App 404** · `/nothing-here` · `inherits`
- [ ] **Boot skeleton** · hard reload any page · `inherits`

## 9. Operator console

Served only on the operator hostname, from a separate build: `https://worker-1.tailc861a9.ts.net:8443`.

- [ ] **Search**: users and workspaces · `/operator` · `inherits`
- [ ] **User page**: ban, view as user · from a result · `inherits`
- [ ] **Workspace page**: freeze, suspend, quota overrides · from a result · `inherits`

## 10. Public site

- [ ] **Landing: header** and phone layout · `/` · `new`
- [ ] **Landing: hero** and demo · `/` · `new`
- [ ] **Landing: features showcase** · `/#features` · `new`
- [ ] **Landing: workflow** · `/#workflow` · `new`
- [ ] **Landing: open source stack, closing call, footer** · `/` · `new`
- [ ] **Docs home** · `/docs` · `inherits`
- [ ] **Docs chrome**: sidebar, contents rail, page transition, search, theme · any guide · `inherits`
- [ ] **Docs on a phone** · any guide at phone width · `inherits`
- [ ] **Getting started** · `/docs/getting-started` · `inherits`
- [ ] **Publishing posts** · `/docs/publishing` · `inherits`
- [ ] **Media** · `/docs/media` · `inherits`
- [ ] **Channels** · `/docs/channels` · `inherits`
- [ ] **Analytics** · `/docs/analytics` · `inherits`
- [ ] **Comment inbox** · `/docs/inbox` · `inherits`
- [ ] **Workspaces & Brand Profiles** · `/docs/workspaces` · `inherits`
- [ ] **Settings** · `/docs/settings` · `inherits`
- [ ] **AI Studio and integrations** · `/docs/agent` · `inherits`
- [ ] **Resource usage** · `/docs/resource-limits` · `inherits`
- [ ] **Troubleshooting** · `/docs/troubleshooting` · `inherits`
- [ ] **Privacy, Terms, Cookies** · `/docs/privacy`, `/docs/terms`, `/docs/cookies` · `inherits`
- [ ] **Public 404** · `/nothing-here` · `new`

## 11. Cannot be opened in the preview

- [ ] **Impersonation banner**: needs a real operator session · `untouched`
- [ ] **Crash screen** (route and app error boundaries): needs a thrown error · `inherits`
- [ ] **Emails** (invitation, password reset, verify address): plain HTML in `packages/auth`, which is backend and was left alone · `untouched`
- [ ] **DevBox**: developer tool, never shipped to users · `inherits`
