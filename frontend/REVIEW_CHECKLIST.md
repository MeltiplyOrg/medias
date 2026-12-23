# Frontend rework review

The rework is done only when every box below is ticked by the reviewer. Nobody else ticks a box.

A screen is ticked when all the boxes under it are. If something feels off, leave the box open and write what is wrong under it.

- App (mock data): `https://worker-1.tailc861a9.ts.net:3000`
- Public site: `https://worker-1.tailc861a9.ts.net:4321`
- Operator console: `https://worker-1.tailc861a9.ts.net:8443`
- Theme: account menu at the bottom of the sidebar → Theme.
- Scenarios: add `?previewScenario=<name>` and reload. It stays while you move inside the app.
- Refreshing resets any change you made.
- Skeletons on demand: DevBox (bottom left) → Skeletons.

**Status**

- `new`: layout or structure was rebuilt on this branch.
- `inherits`: picks up the new colours and controls, but its own layout was not rebuilt. Look hardest at these.
- `untouched`: not part of the rework.

## 0. On every screen

Run these while you go through the rest.

- [ ] **Polish** · any screen · `new`
  - [ ] Light and dark: every text readable, no invisible dark logos (Threads, TikTok)
  - [ ] Phone width (390px): nothing overflows sideways, nothing hides behind the bottom pill, targets are easy to tap
  - [ ] Browser zoom 200%: still usable
  - [ ] Tab through: a visible focus ring on every control, in a sensible order; Enter and Space work
  - [ ] Escape closes the top layer only, and focus returns to what opened it
  - [ ] Hover and press: each control responds; a card never changes colour when pressed
  - [ ] Nothing flickers, jumps or snaps when data arrives, a panel opens or a filter changes
  - [ ] Buttons are pills; dialogs and drawers share one look (white cards on a soft canvas)
  - [ ] Only one accent colour, except status, destructive and platform logos
  - [ ] No text or button repeating what the screen already says
- [ ] **Reduced motion** · turn on the system setting, then reload · `new`
  - [ ] No travelling, bouncing or looping animation anywhere
  - [ ] Everything still opens, switches and shows the same information

## 1. Shell

- [ ] **Sidebar** · any page · `new`
  - [ ] Selection highlight glides to the new item instead of jumping
  - [ ] Rows respond to hover without shifting their text
- [ ] **Sidebar collapse** · Ctrl B (⌘B), or the row above your account · `new`
  - [ ] Springs open and closed; icons do not move at all
  - [ ] Tooltips name each item when collapsed
  - [ ] State is remembered after reload (with optional cookies allowed)
- [ ] **Brand Profile folders** · `/posts` · `new`
  - [ ] Chevron turns with a little bounce; channels unfold smoothly
  - [ ] Selecting a profile or channel filters the page
  - [ ] Warning triangle on channels that need attention
  - [ ] Manage and “Show channels” buttons appear on hover, and are reachable by keyboard
- [ ] **Workspace switcher, Help menu, Account menu** · sidebar and top bar · `new`
  - [ ] Each menu opens from its button, arrows move, Escape closes
  - [ ] Theme switch in the account menu applies at once: Light, Dark, System
- [ ] **Breadcrumb** · top bar · `new`
  - [ ] Brand Profile crumb menu switches profile and the page follows
- [ ] **Search** · Ctrl K (⌘K) · `new`
  - [ ] Arrow keys move the highlight, Enter opens, mouse hover takes over the highlight
  - [ ] Typing filters pages and Brand Profiles; nonsense shows the empty message
  - [ ] One focus ring on the field, no double border
- [ ] **Bottom pill** · any page · `new`
  - [ ] Create post leans toward the cursor as you approach, and grows a little; the black pill stays put
  - [ ] Press it: a small squash
  - [ ] Move between Posts, Channels, Queues and Analytics: the pill morphs to Create post, Add account or Create Brand Profile, Create Queue, and the date range
  - [ ] Open the composer: the pill springs left and becomes the post preview
  - [ ] Close the composer: it returns to its place
- [ ] **Confirm in the pill** · delete any post · `new`
  - [ ] The pill grows into the question while the page dims
  - [ ] Keep, Escape or click outside returns it; confirming runs once even if clicked twice
- [ ] **Toasts** · `/channels` → a channel → copy its ID · `inherits`
  - [ ] Slides in, can be dismissed, stacks cleanly, never covers the pill
- [ ] **Cookie banner** · private window · `inherits`
  - [ ] Accept, reject and manage all work; it does not return after a choice
- [ ] **Phone navigation menu** · phone width, menu button · `new`
  - [ ] Slides in solid, not faded; closes after choosing a page

## 2. Posts

- [ ] **Grid** · `/posts` · `new`
  - [ ] Newest first; image, text-only and video cards all line up
  - [ ] Hover changes the border or lifts, never the fill
  - [ ] ⋯ menu opens without also opening the drawer
  - [ ] Published cards show views, likes, comments and shares
  - [ ] Plus and minus change the column count, and the number rolls
- [ ] **Table** · view button → Table · `new`
  - [ ] Click each header to sort both ways; the arrow and the order agree
  - [ ] Column headers read in full (Comments, Shares, Impressions)
  - [ ] Group by status or profile; groups collapse smoothly
  - [ ] Columns list hides and shows columns
- [ ] **Calendar, month** · view button → Calendar · `new`
  - [ ] A busy day is a stack that fans apart on hover
  - [ ] Point at a future day: a button schedules a post for that date
  - [ ] A day with more than fits shows “+N more”
- [ ] **Fan ring** · Calendar → a busy day · `new`
  - [ ] Cards spring out one after another; hovering lifts one
  - [ ] Arrows and ← → turn pages; the range label updates
  - [ ] Close: cards fold back before the overlay leaves
- [ ] **Calendar, week** · Month and Week switch · `inherits`
  - [ ] Times line up with their rows; overlapping posts stay readable
- [ ] **Filter & Sort** · `/posts` · `new`
  - [ ] Status, platform, profile, date, sort and group each change the list
  - [ ] The active count badge matches; Reset clears everything
  - [ ] The list dims while updating and keeps its cards
- [ ] **Search posts** · the search field on `/posts` · `new`
  - [ ] Filters the posts on this page as you type; clear button empties it
  - [ ] No match shows “No posts match filters” with a way out
- [ ] **Bulk selection** · tick several cards · `new`
  - [ ] Shift-click selects a range
  - [ ] The pill shows the count; Select all, Invert, Deselect and Delete work
- [ ] **Post drawer** · click a post · `new`
  - [ ] Slides in solid from the right
  - [ ] Click another post: the drawer swaps content without reopening
  - [ ] Click empty space or press Escape to close
- [ ] **Post drawer, analytics** · drawer of “Community dispatch · 01” · `new`
  - [ ] Click a metric: the line morphs to it
  - [ ] Hover or touch the line, or focus it and use ← →: the value and time update
  - [ ] A post with one measurement shows numbers and no chart
- [ ] **Reschedule, retry, cancel pending** · drawer of a scheduled or failed post · `inherits`
  - [ ] Each shows a busy label, then a toast; the status updates in place
  - [ ] A queued post explains why it cannot be rescheduled
- [ ] **Delete post and delete draft** · drawer → bin · `new`
  - [ ] Confirm appears in the pill; after deleting, the drawer closes and a toast appears
  - [ ] A published post warns that it stays live on the platform
- [ ] **Media preview** · drawer → an attachment · `inherits`
  - [ ] Image fills without stretching; video plays; closing returns to the drawer
- [ ] **Empty** · `/posts?previewScenario=empty` · `new`
  - [ ] One clear message, no dead controls
- [ ] **Loading** · `/posts?previewScenario=loading` · `new`
  - [ ] Skeleton has the same shape as the cards, so nothing jumps when they arrive
- [ ] **Failed publications** · `/posts?previewScenario=publication-failed` · `new`
  - [ ] Failed status is obvious; the drawer says why and offers Retry
- [ ] **Errors** · `?previewScenario=permission-denied`, then `server-error` · `inherits`
  - [ ] A readable message with Try again; the server error also shows the unavailable banner
- [ ] **Read-only member** · `/posts?previewScenario=viewer` · `new`
  - [ ] No Create post, edit or delete anywhere

## 3. Composer

Open with Create post.

- [ ] **Drawer** · Create post · `new`
  - [ ] Opens with focus in a sensible place
  - [ ] Character count updates and turns red past a platform limit
  - [ ] The action button renames itself: Save Draft, Schedule Post, Publish
- [ ] **Destinations** · right column · `new`
  - [ ] Choosing a Brand Profile selects its channels; clicking a row toggles it
  - [ ] Disabled and expired channels explain themselves on hover
- [ ] **Channel tabs** · pick several channels · `inherits`
  - [ ] A red dot marks a channel that needs attention
  - [ ] Custom text for one channel does not change the others
  - [ ] Signature switch updates the signature preview
- [ ] **Post preview pill** · while composing · `new`
  - [ ] Text and media appear as you type
  - [ ] Switching platform icons morphs the shape; border matches the pill's roundness
  - [ ] Every logo is visible on black
- [ ] **Publishing** · Draft, Queue, Schedule, Now · `inherits`
  - [ ] The selected segment glides; the fields below change without jumping
- [ ] **Date and time** · Schedule · `inherits`
  - [ ] Calendar and clock popovers; typing digits and Backspace in the time field work
  - [ ] Saving a past time is refused: “Choose a future date and time…”
- [ ] **Queue picker** · Queue · `inherits`
  - [ ] Lists your queues and shows the chosen queue’s time zone
- [ ] **Instagram settings** · Instagram tab · `inherits`
  - [ ] Post type changes which fields show; content options unfold
- [ ] **Facebook settings** · Facebook tab · `inherits`
  - [ ] Method and delivery change the fields; link cards add and remove
  - [ ] Optimization goals read in plain words
- [ ] **TikTok settings** · a TikTok channel · `inherits`
  - [ ] Disclosure switches explain themselves
- [ ] **YouTube settings** · YouTube tab · `inherits`
  - [ ] Title counter; visibility and made-for-kids are required, and errors name them
- [ ] **Threads settings** · Threads tab · `inherits`
  - [ ] “Who can reply” reads in plain words
  - [ ] Account-gated options unfold
- [ ] **Attachments** · add or drag files · `inherits`
  - [ ] Drop zone highlights while dragging
  - [ ] Progress bar; pause, resume, retry, cancel
  - [ ] Move earlier and later, replace, remove
  - [ ] Adding the same file twice is refused with a message
- [ ] **Validation** · `/posts?previewScenario=validation-error`, then save · `inherits`
  - [ ] Errors are listed together and nothing you typed is lost
- [ ] **Leaving** · type something, then close or navigate away · `new`
  - [ ] Closing offers keep editing or discard, navigating away also offers save draft; an empty composer closes at once

## 4. Analytics

- [ ] **Overview** · `/analytics` · `new`
  - [ ] Metric cards: the selected one is tinted; the info dot explains each
  - [ ] Gauge, platform bars and top posts fill in with a short animation
  - [ ] “View all” goes to Posts tab
- [ ] **Line charts** · click Views, Followers, Published destinations · `new`
  - [ ] The line morphs between metrics; the big number rolls
  - [ ] Hover, touch and ← → move the marker; Escape or leaving resets
  - [ ] Pick a platform: its line in colour, the total faint behind
  - [ ] Day, Week, Month redraw cleanly
- [ ] **Best time to post** · `/analytics` · `new`
  - [ ] Hover or arrow through the squares: day, hour and value update
  - [ ] Engagement, Likes, Views switch; faded squares mean one post
  - [ ] “Next best” chips make sense
- [ ] **Breakdown** · `/analytics` → Breakdown · `new`
  - [ ] Platforms compare clearly; numbers add up to the cards
- [ ] **Top posts table** · `/analytics` → Posts · `new`
  - [ ] Change the ranking metric; the order follows
- [ ] **Filter** · top right · `new`
  - [ ] Brand Profile and platform changes visibly change the numbers
  - [ ] Old numbers stay, dimmed, until new ones arrive
- [ ] **Date range** · the pill · `new`
  - [ ] 7D, 30D, 90D, 12M glide; digits roll
- [ ] **Empty and loading** · `/analytics?previewScenario=empty`, then `loading` · `new`
  - [ ] Empty offers Open Channels
  - [ ] Skeleton matches the layout

## 5. Channels

- [ ] **Accounts table** · `/channels` · `new`
  - [ ] Search and filters narrow the rows; counts follow
  - [ ] Select several and disconnect; a partial failure keeps the failed ones selected
  - [ ] Connection column: healthy, warning and expired are distinct
- [ ] **Brand Profiles tab** · `/channels` → Brand Profiles · `new`
  - [ ] Tab highlight glides; the pill changes to Create Brand Profile
- [ ] **Channel settings** · a row → ⋯ · `new`
  - [ ] Copy channel ID and username show a toast
  - [ ] Permissions are listed; re-authenticate shows a spinner
- [ ] **Disconnect** · ⋯ → Disconnect · `new`
  - [ ] Confirm in the pill; the row leaves after it succeeds
- [ ] **Add account** · the pill · `new`
  - [ ] Platform search; unavailable platforms say why
- [ ] **Brand Profile dialog** · create or edit a profile · `new`
  - [ ] Buttons stay pinned while the content scrolls
  - [ ] Colour honeycomb: click or use arrows, Home, End
  - [ ] Symbol field accepts a code point and previews it
  - [ ] Delete asks in the pill
- [ ] **Reconnect and expired** · `/channels?previewScenario=channel-expired` · `inherits`
  - [ ] Every affected channel says what to do
- [ ] **Empty** · `/channels?previewScenario=empty` · `inherits`
  - [ ] One message with a way forward
- [ ] **Choose account after sign-in** · [/channels/connect](https://worker-1.tailc861a9.ts.net:3000/channels/connect?selection_id=select_session_alpha_1234567890&provider=facebook) · `new`
  - [ ] Pick an account and a profile; the button enables only when both are chosen
  - [ ] Keyboard arrows move between choices
  - [ ] A profile that already has this platform is unavailable

## 6. Queues

- [ ] **List and calendar** · `/queues` · `new`
  - [ ] Picking a queue highlights it and shows its slots
  - [ ] “Next in this view” matches the calendar
- [ ] **One queue** · click a queue · `new`
  - [ ] Posts in slots open; Remove from Queue confirms in the pill
- [ ] **Create and edit** · the pill, or Edit · `new`
  - [ ] Add and remove weekly slots
  - [ ] Time zone picker: type to search, arrows move a sliding highlight, Escape closes only the picker
  - [ ] A validation problem keeps the dialog and your input
- [ ] **Delete** · Delete Queue · `new`
  - [ ] Confirm in the pill
- [ ] **Empty** · `/queues?previewScenario=empty` · `inherits`
  - [ ] Says how to start

## 7. Settings

- [ ] **Section list** · `/settings` · `new`
  - [ ] Highlight glides; the URL changes; Back works
  - [ ] On a phone the list scrolls to the active section
- [ ] **Appearance** · `/settings?section=appearance` · `new`
  - [ ] Theme applies at once
- [ ] **Language** · `/settings?section=language` · `new`
  - [ ] Every language applies without reload
  - [ ] German and Vietnamese: no clipped labels
- [ ] **Publishing** · `/settings?section=publishing` · `new`
  - [ ] Recipients and signature templates add and remove; invalid input is explained
- [ ] **Account** · `/settings?section=account` · `new`
  - [ ] Name saves with feedback; sign out is here
- [ ] **Privacy** · `/settings?section=privacy` · `inherits`
  - [ ] Switches state what they share
- [ ] **Password and two-factor** · `/settings?section=security` · `inherits`
  - [ ] Mismatched passwords are caught
  - [ ] Authenticator setup, backup codes and disable all confirm clearly
- [ ] **API keys** · Security → API keys · `inherits`
  - [ ] The new secret is shown once with a copy button
  - [ ] The list does not blink on refresh; focus returns to “Create API key”
  - [ ] Revoke asks first
- [ ] **Your data** · `/settings?section=data` · `inherits`
  - [ ] Export shows progress or a clear failure
  - [ ] Deletion asks and shows its steps
- [ ] **Members** · `/settings?section=administration` · `inherits`
  - [ ] Change role, suspend, reactivate, remove: each confirms or toasts
- [ ] **Invite a member** · Members → Invite · `new`
  - [ ] Bad email refused; success shows a pending invitation
- [ ] **Workspace** · Administration → Workspace · `inherits`
  - [ ] Rename saves; seat numbers agree
- [ ] **Transfer ownership, delete account** · same tab · `new`
  - [ ] Both require a deliberate second step
- [ ] **Audit** · Administration → Audit · `inherits`
  - [ ] Search and filters; a row expands to before and after
  - [ ] Paging works
- [ ] **Runtime** · Administration → Runtime · `inherits`
  - [ ] Replay a dead letter and see it leave the list
- [ ] **Billing** · `/settings?section=billing` and `/settings/billing` · `inherits`
  - [ ] Usage against limits reads correctly; both addresses agree

## 8. Outside the workspace

- [ ] **Sign in** · `/sign-in?previewScenario=signed-out` · `inherits`
  - [ ] Wrong input is explained; the button says it is working
  - [ ] The eye button shows and hides the password (also on setup, invitation and transfer ownership)
- [ ] **Forgot password, resend verification** · from Sign in · `inherits`
  - [ ] Ask for an email first; confirm what was sent
- [ ] **Two-factor** · `/sign-in?previewScenario=two-factor`, sign in with anything · `inherits`
  - [ ] Switch between authenticator and backup code; Back returns
- [ ] **Owner setup** · `/sign-in?previewScenario=first-run` · `inherits`
  - [ ] Password rules are stated before you fail them
- [ ] **Onboarding** · create the owner above · `inherits`
  - [ ] Every step, including Skip; progress indicator moves; phone width
- [ ] **Invitation** · `/invitations/accept?token=preview-invitation` (add `&previewScenario=signed-out`) · `inherits`
  - [ ] Signed out creates an account; signed in joins; email is locked
- [ ] **Device approval** · `/device` · `new`
  - [ ] Typing advances through the boxes, Backspace goes back, arrows move, paste fills all
  - [ ] Review lists permissions; Approve and Deny each end on a clear screen
  - [ ] The card widens in one step when the request appears: text never re-wraps mid-way, no scrollbar flashes
- [ ] **Impersonate, expired link** · `/impersonate` · `inherits`
  - [ ] Says how to start again
- [ ] **App 404** · `/nothing-here` · `inherits`
  - [ ] One way back
- [ ] **Boot** · hard reload any page · `inherits`
  - [ ] No white flash; the skeleton becomes the page without jumping
  - [ ] First visit: headings and buttons do not change shape as the font arrives

## 9. Operator console

`https://worker-1.tailc861a9.ts.net:8443`

- [ ] **Search** · `/operator`, search “alpha” · `inherits`
  - [ ] Users and workspaces link to their pages
- [ ] **User page** · from a result · `inherits`
  - [ ] Ban and View as user ask for a reason
- [ ] **Workspace page** · from a result · `inherits`
  - [ ] Freeze, suspend and quota overrides ask for a reason

## 10. Public site

- [ ] **Header** · `/` · `new`
  - [ ] Logo, GitHub stars and Get started never wrap on a phone
  - [ ] Arrow and star nudge on hover
- [ ] **Hero** · `/` · `new`
  - [ ] Headline pills and dots sit on the line on every width
  - [ ] The desktop walkthrough demo is crisp, 16:9, and does not shift the page
- [ ] **Features** · `/#features` · `new`
  - [ ] Pick a channel: caption, tag and count change, the number rolls
  - [ ] Add to queue fills the next slot, then “Show next week”
  - [ ] Switch content:write off: the response changes
  - [ ] Three panels stack cleanly on a phone
- [ ] **Workflow** · `/#workflow` · `new`
  - [ ] Images react gently to hover
- [ ] **Open source stack, closing, footer** · `/` · `new`
  - [ ] Two columns on phones
  - [ ] Every link goes somewhere real
  - [ ] Palette swatches look intentional
- [ ] **Docs home** · `/docs` · `inherits`
  - [ ] Cards and links
- [ ] **Docs chrome** · any guide · `inherits`
  - [ ] Search opens, filters and navigates
  - [ ] Contents rail follows your scrolling
  - [ ] Hover a heading to copy its link
  - [ ] Page transition is smooth; the theme switch works; the sidebar collapses
- [ ] **Docs on a phone** · any guide · `inherits`
  - [ ] Menu and contents open and close; code scrolls inside its box
- [ ] **Getting started** · `/docs/getting-started` · `inherits`
  - [ ] Reads well; names match the app
- [ ] **Publishing posts** · `/docs/publishing` · `inherits`
  - [ ] Reads well; names match the app
- [ ] **Media** · `/docs/media` · `inherits`
  - [ ] Reads well; names match the app
- [ ] **Channels** · `/docs/channels` · `inherits`
  - [ ] Reads well; names match the app
- [ ] **Analytics** · `/docs/analytics` · `inherits`
  - [ ] Reads well; names match the app
- [ ] **Comment inbox** · `/docs/inbox` · `inherits`
  - [ ] Reads well; names match the app
- [ ] **Workspaces & Brand Profiles** · `/docs/workspaces` · `inherits`
  - [ ] Reads well; names match the app
- [ ] **Settings** · `/docs/settings` · `inherits`
  - [ ] Reads well; names match the app
- [ ] **AI Studio and integrations** · `/docs/agent` · `inherits`
  - [ ] Reads well; names match the app
- [ ] **Resource usage** · `/docs/resource-limits` · `inherits`
  - [ ] Reads well; names match the app
- [ ] **Troubleshooting** · `/docs/troubleshooting` · `inherits`
  - [ ] Reads well; names match the app
- [ ] **Privacy** · `/docs/privacy` · `inherits`
  - [ ] Reads well; names match the app
- [ ] **Terms** · `/docs/terms` · `inherits`
  - [ ] Reads well; names match the app
- [ ] **Cookies** · `/docs/cookies` · `inherits`
  - [ ] Reads well; names match the app
- [ ] **Public 404** · `/nothing-here` · `new`
  - [ ] Dot grid background, one way home

## 11. Cannot be opened in the preview

- [ ] **Impersonation banner** · needs a real operator session · `untouched`
- [ ] **Crash screens** · needs a thrown error · `inherits`
- [ ] **Emails** · plain HTML in `packages/auth`, which is backend and was left alone · `untouched`
- [ ] **DevBox** · developer tool, never shipped to users · `inherits`
