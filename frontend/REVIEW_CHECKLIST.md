# Frontend rework review

The rework is done only when every box below is ticked by the reviewer. Nobody else ticks a box.

A screen is ticked when all the boxes under it are. If something feels off, leave the box open and write what is wrong under it.

Boxes are what needs a person: look, feel, motion and touch, plus what could not be run. A “Checked” line is what was run in a real browser against the mock preview on 2026-12-23 or later. It is not a tick. A screen with no boxes under it only needs a look.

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
  - [ ] Phone width: targets are easy to tap; calendar and tables pan comfortably
  - [ ] 200% zoom is still usable (the top-bar names cut off early)
  - [ ] Tab order is sensible, Enter and Space work, focus shows inside drawers, dialogs and menus
  - [ ] Hover and press: each control responds; a card never changes colour when pressed
  - [ ] Nothing flickers, jumps or snaps when data arrives, a panel opens or a filter changes
  - [ ] Dialogs and drawers share one look, buttons are pills, one accent, nothing repeats itself
  - [ ] Colour means something: red for sign out, disconnect and delete, green and red for follower changes and publication status, grey everywhere else
  - Checked: Every app screen, including empty, loading, error and read-only, in light and dark at 1280 and 390 px: no sideways overflow, nothing under the pill, no console errors. 15 screens at 200% zoom: no overflow. Focus rings show on page controls. Escape closes menus and popovers and returns focus.
- [ ] **“Create new” cards** · end of Posts (table and grid), Accounts, Brand Profiles, Queue tabs, API keys, signatures and recipients · `new`
  - [ ] The dashed card opens the same dialog or adds the same row as the button it stands for
  - [ ] The plus turns and grows under the pointer; the card does not shift
  - Checked: Each one opens or adds on click; none shows to a read-only member; no sideways scroll at 320 px.
- [ ] **On your own phone** · any screen · `new`
  - [ ] Dialogs rise from the bottom and the main action sits under your thumb
  - [ ] Calendar: picking a day lists its posts; week reads day by day
  - [ ] Composer: save or schedule stays reachable while the keyboard is open
  - [ ] Analytics and Channels read as cards; dragging a finger across a chart reads its values
  - [ ] Info marks open on tap
  - Checked: In phone emulation no route scrolls sideways at 320 or 390 px. Not tried on a real iPhone or Android phone.
- [ ] **Reduced motion** · turn on the system setting, then reload · `new`
  - [ ] No travelling, bouncing or looping animation on anything not listed below
  - Checked: Menus, filter, composer, post drawer, search, sidebar collapse, tabs and Add account: nothing travels and they show the same things.

## 1. Shell

- [ ] **Sidebar** · any page · `new`
  - [ ] Selection highlight glides to the new item instead of jumping
  - [ ] Rows respond to hover without shifting their text
- [ ] **Sidebar collapse** · Ctrl B (⌘B), or the button beside the Medias name · `new`
  - [ ] Springs open and closed
  - Checked: Icons stay put, tooltips name each item, the state survives a reload once optional cookies are allowed.
- [ ] **Sidebar resize** · drag the sidebar’s right edge · `new`
  - [ ] The edge lights up under the pointer and follows the drag without lag
  - [ ] Dragging far left folds it to icons; dragging out opens it again
  - [ ] Double-click folds and restores it; the width survives a reload
  - Checked: Arrow keys and Enter work on the focused edge; resizing the window keeps the width.
- [ ] **Remembered choices** · allow functional storage, change these, reload · `new`
  - [ ] Posts keep the view, sort, group, columns and calendar Month or Week
  - [ ] Analytics keeps the tab, range, ranking metric, Day/Week/Month, hidden lines and table sort
  - [ ] Queues keep the last Queue and Upcoming or Sent; Channels keep their tab
  - [ ] Filters and search start clean, so nothing is hidden by surprise
  - Checked: A link that names a view or range wins over the remembered one; withdrawing consent forgets everything.
- [ ] **Brand Profile folders** · `/posts` · `new`
  - [ ] Folders start closed; an opened one stays open after a reload
  - [ ] Chevron turns with a little bounce; channels unfold smoothly
  - [ ] Manage and “Show channels” buttons appear on hover
  - Checked: Choosing a profile filters the page. Choosing a channel opens Channels on its profile; it does not filter the page you are on. Expired channels carry a warning, and a closed folder holding one shows it too. Tab reaches “Show channels” and the channel rows.
- [ ] **Workspace switcher, Help menu, Account menu** · sidebar and top bar · `new`
  - [ ] Account menu → Theme: Light and System apply at once
  - Checked: All three open from the keyboard, arrows move, Escape closes and returns focus. Dark applies at once.
- [ ] **Breadcrumb** · top bar · `new`
  - Checked: The Brand Profile crumb menu switches profile.
- [ ] **Search** · Ctrl K (⌘K) · `new`
  - [ ] It grows out of the search button and shrinks back into it
  - [ ] The field stays put while the list springs shorter and taller
  - [ ] The highlight glides between rows, matched letters are marked
  - [ ] The dim behind it is light enough
  - Checked: Arrows and Enter work, hover takes over the highlight, Brand Profiles are found, nonsense shows the empty message.
- [ ] **Centre dialogs** · Add account, Create Queue, Brand Profile, Invite, Create API key · `new`
  - [ ] Each grows out of the button that opened it and returns there
  - [ ] Escape halfway through opening turns it around without a jump
  - Checked: All five in both palettes; phone layout; reduced motion only fades.
- [ ] **Bottom pill** · any page · `new`
  - [ ] Create post leans toward the cursor and grows a little; the black pill stays put
  - [ ] The coloured ring flows around it, and sits still with reduced motion
  - [ ] Press it: a small squash
  - [ ] Scroll to the end of Posts, Logs or the Analytics ranking: arrows join the pill and leave when you scroll away; Create post stays still meanwhile
  - [ ] Little empty space is left under the last row, and nothing sits under the pill
  - [ ] Open the composer: the pill springs left and becomes the post preview; close it and it returns
  - Checked: The label follows the page: Create post, Add account, Create Brand Profile, Create Queue, date range.
- [ ] **Confirm in the pill** · delete any post · `new`
  - [ ] The pill grows into the question while the page dims
  - Checked: Keep, Escape and a click outside dismiss it; a double-click deletes once.
- [ ] **Toasts** · `/channels` → a channel → copy its ID · `inherits`
  - [ ] Slides in, dismisses and stacks cleanly
  - Checked: A copy toast appears clear of the pill.
- [ ] **Cookie banner** · private window · `inherits`
  - [ ] Manage preferences works; on a phone the banner covers the pill until answered
  - Checked: Reject and Allow functional are remembered after a reload.
- [ ] **Phone navigation menu** · phone width, menu button · `new`
  - [ ] Slides in solid, not faded
  - Checked: Closes after choosing a page.

## 2. Posts

- [ ] **Grid** · `/posts` · `new`
  - [ ] Image, text-only and video cards line up
  - [ ] Clicking anywhere on a card, image and video included, opens the post
  - [ ] Hover changes the border or lifts, never the fill
  - [ ] Published cards show views, likes, comments and shares
  - [ ] The column number rolls
  - [ ] Columns sits under Table, Calendar and Grid in the view menu; hovering a view slides the highlight to it
  - Checked: Newest first; ⋯ opens without the drawer; plus and minus change the column count.
- [ ] **Table** · view button → Table · `new`
  - [ ] Sort arrow and order agree
  - [ ] No sideways scroll at any width: full names on a wide window, icon headings when narrower, stacked rows on a phone
  - [ ] Column headers read in full (Comments, Shares, Impressions)
  - [ ] More than 60 posts turn by Next page and Previous page, as in Grid
  - [ ] Groups collapse smoothly
  - Checked: Post, Status, Publish date, Brand Profile and Likes sort both ways; grouping by profile collapses; a column hides.
- [ ] **Calendar, month** · view button → Calendar · `new`
  - [ ] Today is outlined: its date cell in Month, its whole column in Week
  - [ ] A busy day reads as one card with a short list that fills its height
  - Checked: With a Brand Profile selected a future day offers to schedule; busy days end in “+N more” only when the rows do not fit.
- [ ] **Fan cards** · Calendar → a busy day · `new`
  - [ ] Cards morph out of the day and back into it, with nothing fading or dimming
  - [ ] Turning a page slides the contents while the cards stay put
  - [ ] With a post open, picking another card switches the drawer
  - [ ] Clicking another busy day morphs the cards to it without closing first
  - [ ] Keyboard: Enter opens a day, arrows move between cards, PageUp/PageDown turn pages, Enter opens the post, Tab reaches it, Escape steps back
  - Checked: Twelve cards on desktop (six above, six below), six on a phone, all on screen; the close button sits on the clicked day and also closes the open post; Escape closes the post first, then the cards.
- [ ] **Calendar, week** · Month and Week switch · `inherits`
  - [ ] Times line up with their rows; overlapping posts stay readable
- [ ] **Filter & Sort** · `/posts` · `new`
  - [ ] Platform, profile and date filters change the list
  - [ ] The list dims while updating and keeps its cards
  - Checked: Status filter, count badge, Reset, both sort orders and grouping work.
- [ ] **Filter and view, one panel** · `/posts`, open Filter & Sort, then press the view button · `new`
  - [ ] The panel stays open and reshapes into the view list, and back again
  - [ ] Pressing the open button closes it
  - [ ] Keyboard: Enter opens, arrows move, Enter picks a view and closes; Escape returns to the button
  - Checked: Light, dark, phone and reduced motion; dropdowns inside Filter open and close without closing the panel.
- [ ] **Search posts** · the search field on `/posts` · `new`
  - Checked: Filters as you type, clear empties it, no match offers Clear filters.
- [ ] **Bulk selection** · tick several cards · `new`
  - [ ] Deselect, and Delete from the pill
  - Checked: Shift-click selects a range; the pill counts; Select all and Invert work.
- [ ] **Post drawer** · click a post · `new`
  - [ ] Slides in solid from the right
  - [ ] The post reads as it will look on the selected platform, with its full caption
  - [ ] With the drawer open, clicking another post morphs in place: title and preview slide, the progress line glides, nothing blanks or redraws
  - [ ] With the drawer open, switching Queue, Upcoming/Sent, an analytics tab or a page slides it out; it never just disappears
  - Checked: Clicking another post swaps the content; Escape and a click outside close it.
- [ ] **Post drawer, progress line** · open a draft, a scheduled, a published and a failed post · `new`
  - [ ] The line pours in as one unbroken bar and the knots pop; the current knot is the status, red when failed
  - [ ] Press a knot (or use ← →): its time shows underneath
  - [ ] A scheduled post shows how far it is to publishing; a post being published pulses
  - [ ] A text-only post has no media step
  - Checked: Draft, scheduled, queued, processing, published and failed, both palettes, phone and reduced motion.
- [ ] **Post drawer, channels** · a post with two channels, such as “Labs roadmap” · `new`
  - [ ] Switching channel changes the progress line, the actions and the preview together
  - [ ] It opens on the failed channel when there is one
- [ ] **Post drawer, analytics** · drawer of “Community dispatch · 01” · `new`
  - [ ] One chart shows every metric; each number above it turns its own line off and on
  - [ ] Hovering a number picks out its line
  - [ ] The lines morph as the scale changes ("Log scale" shows only when the sizes differ a lot)
  - [ ] Touch the chart on a phone: every number and the time update
  - [ ] A post with one measurement shows numbers and no chart
  - Checked: All lines on by default; toggles, hover, ← →, both palettes, phone and reduced motion.
- [ ] **Reschedule, retry, cancel pending** · drawer of a scheduled or failed post · `inherits`
  - [ ] Reschedule a scheduled post that is not queued, and retry a failed one: busy label, toast, status updates
  - Checked: A queued post explains why it cannot be rescheduled. Cancel pending confirms in the pill, toasts and turns to Cancelled. A failed publication offers Retry.
- [ ] **Delete post and delete draft** · drawer → bin · `new`
  - [ ] Deleting a draft reads right
  - Checked: Confirm appears in the pill, the drawer closes, a toast appears; a published post warns that it stays live.
- [ ] **Attachments** · post drawer · `new`
  - [ ] Several files page inside the preview with the arrows; video does not play here (nor did it before)
- [ ] **Empty** · `/posts?previewScenario=empty` · `new`
  - [ ] One clear message, no dead controls
  - Checked: No search field when there is nothing to search.
- [ ] **Loading** · `/posts?previewScenario=loading` · `new`
  - [ ] Skeleton has the same shape as the cards (on phones the heights differ a little)
- [ ] **Failed publications** · `/posts?previewScenario=publication-failed` · `new`
  - [ ] Failed status is obvious and the drawer says why
  - Checked: Retry is offered.
- [ ] **Errors** · `?previewScenario=permission-denied`, then `server-error` · `inherits`
  - [ ] The message is readable; under a server error the banner and the page say much the same
  - Checked: Try again shows for both; the unavailable banner only for the server error.
- [ ] **Read-only member** · `/posts?previewScenario=viewer` · `new`
  - [ ] No schedule buttons on the calendar
  - Checked: No Create post, selection boxes, edit, delete, reschedule, cancel or retry.

## 3. Composer

Open with Create post.

- [ ] **Drawer** · Create post · `new`
  - [ ] Opens with focus in a sensible place
  - Checked: The count turns red past a limit; the button renames with the publishing mode.
- [ ] **Destinations** · right column · `new`
  - [ ] Clicking a channel row toggles it
  - [ ] Expired channels explain themselves on hover
  - Checked: Choosing a Brand Profile selects its channels; a disabled channel explains on hover.
- [ ] **Channel tabs** · pick several channels · `inherits`
  - [ ] A red dot marks a channel that needs attention
  - Checked: Custom text stays on its channel; the signature switch updates the preview.
- [ ] **Post preview pill** · while composing · `new`
  - [ ] Media appears as you add it
  - [ ] Switching platform icons morphs the shape; border matches the pill's roundness
  - [ ] Every logo is visible on black
  - Checked: Typed text appears.
- [ ] **Publishing** · Draft, Queue, Schedule, Now · `inherits`
  - [ ] The selected segment glides; the fields below change without jumping
- [ ] **Date and time** · Schedule · `inherits`
  - [ ] Pick a date and a time from the popovers
  - [ ] Backspace in the time field behaves
  - Checked: Typing digits works; Escape closes only the popover and returns focus; a past time is refused.
- [ ] **Queue picker** · Queue · `inherits`
  - Checked: Lists your queues with the chosen queue’s time zone.
- [ ] **Instagram settings** · Instagram tab · `inherits`
  - [ ] The unfolded options read well
  - Checked: With a video attached the post type changes the fields; content options unfold.
- [ ] **Facebook settings** · Facebook tab · `inherits`
  - [ ] Delivery does what you expect
  - [ ] Optimization goals read in plain words
  - Checked: Method changes the fields; link cards add and remove.
- [ ] **TikTok settings** · a TikTok channel · `inherits`
  - [ ] Disclosure switches explain themselves
- [ ] **YouTube settings** · YouTube tab · `inherits`
  - [ ] Title counter counts
  - Checked: A missing title, visibility and made-for-kids are each named.
- [ ] **Threads settings** · Threads tab · `inherits`
  - [ ] “Who can reply” reads in plain words
  - Checked: Account-gated options unfold.
- [ ] **Attachments** · add or drag files · `inherits`
  - [ ] Progress bar; pause, resume, retry, cancel
  - [ ] Move earlier and later, replace, remove
  - Checked: The drop zone highlights on drag; adding works; the same file twice is refused with a message.
- [ ] **Validation** · `/posts?previewScenario=validation-error`, then save · `inherits`
  - Checked: When the server refuses a save, the errors are listed and your text is kept.
- [ ] **Leaving** · type something, then close or navigate away · `new`
  - Checked: Closing offers keep editing or discard; navigating away also offers save draft; an empty composer closes at once.

## 4. Analytics

- [ ] **Overview** · `/analytics` · `new`
  - [ ] Gauge, platform bars and top posts fill in with a short animation
  - Checked: The info dot explains, “View all” goes to Posts.
- [ ] **All six figures on one chart** · `/analytics` · `new`
  - [ ] Six lines show at once; each card above turns its own line off and on
  - [ ] Lines are smooth curves that pass through every point and never dip below zero
  - [ ] Hovering a card picks out its line
  - [ ] Pointing at a date rolls every card to that period; followers show what was gained (“+869”)
  - [ ] Day, Week, Month morph the lines and the dates slide to their places
  - [ ] Sweeping quickly across the chart stays smooth in Day, Week and Month; the cards keep up and go back to the totals when the pointer leaves
  - [ ] On a phone, the same figures sit inside the chart card, and a tap holds its date
  - Checked: Cards toggle, ← → and Escape move and reset the marker, granularity switches work.
- [ ] **Best time to post** · `/analytics` · `new`
  - [ ] Faded squares mean one post; “Next best” chips make sense
  - [ ] Engagement, Likes and Views morph the bars, the ring glides and the headline rolls
  - Checked: Arrows move through the squares; Engagement, Likes and Views switch.
- [ ] **Breakdown** · `/analytics` → Breakdown · `new`
  - [ ] Platforms compare clearly
  - [ ] Sorting a column never moves the columns; rows glide into their new order
  - Checked: The table rows add up to the cards; column widths match across sorts.
- [ ] **Top posts** · `/analytics` → Posts · `new`
  - [ ] Each row shows the post’s media beside its title
  - [ ] Views, Likes, Comments and Shares column headers glide the rows into their new ranks
  - [ ] A row opens the post beside the ranking; “Open Post” goes to it
  - [ ] Next page and Previous page turn the list; a page fits the window, so it never scrolls
  - Checked: Sorting changes the order and keeps the columns still; 9 rows per page at 1813×983, 6 at 1440×800 and on a phone.
- [ ] **Filter** · top right · `new`
  - [ ] Old numbers stay, dimmed, until new ones arrive
  - Checked: Brand Profile and platform change the numbers.
- [ ] **Date range** · the pill · `new`
  - [ ] Ranges glide and digits roll; charts morph without a skeleton
  - [ ] The pill is centred under the page, with the sidebar open or folded
  - [ ] Changing page morphs the pill; its button follows the cursor without being cut off
  - Checked: The range changes the numbers.
- [ ] **Empty and loading** · `/analytics?previewScenario=empty`, then `loading` · `new`
  - [ ] Skeleton matches the layout
  - Checked: Empty offers Open Channels.

## 5. Channels

- [ ] **Accounts table** · `/channels` · `new`
  - [ ] A partial disconnect failure keeps the failed ones selected
  - [ ] Healthy, warning and expired are distinct
  - Checked: Search and filters narrow rows and counts; bulk disconnect confirms in the pill.
- [ ] **Brand Profiles tab** · `/channels` → Brand Profiles · `new`
  - [ ] Tab highlight glides
  - Checked: The pill changes to Create Brand Profile.
- [ ] **Channel settings** · a row → ⋯ · `new`
  - [ ] Copy username shows a toast; re-authenticating an expired channel shows a spinner
  - Checked: Copying the channel ID toasts; permissions are listed.
- [ ] **Disconnect** · ⋯ → Disconnect · `new`
  - Checked: Confirms in the pill; the row leaves.
- [ ] **Add account** · the pill · `new`
  - [ ] Unavailable platforms say why
  - Checked: Platform search works.
- [ ] **Brand Profile dialog** · create or edit a profile · `new`
  - [ ] Buttons stay pinned while the content scrolls
  - [ ] Arrows and clicking pick colours on the honeycomb
  - Checked: Home and End move through colours; delete asks in the pill.
- [ ] **Reconnect and expired** · `/channels?previewScenario=channel-expired` · `inherits`
  - [ ] Every affected channel says what to do
  - Checked: Flagged rows explain “reconnection required” on hover.
- [ ] **Empty** · `/channels?previewScenario=empty` · `inherits`
  - [ ] One message with a way forward
- [ ] **Choose account after sign-in** · [/channels/connect](https://worker-1.tailc861a9.ts.net:3000/channels/connect?selection_id=select_session_alpha_1234567890&provider=facebook) · `new`
  - Checked: The button enables only once both are chosen; arrows move between choices; Alpha Brand, which already has a Facebook Page, is not offered.

## 6. Queues

- [ ] **Tabs** · `/queues` · `new`
  - [ ] The highlight glides and the page slides the way you moved
  - Checked: With every Brand Profile shown each tab carries its face; the row scrolls sideways on a phone.
- [ ] **Weekly slots** · top card · `new`
  - [ ] The week reads at a glance
  - Checked: Today is marked and the clock is in the Queue’s time zone; all seven days fit a phone.
- [ ] **Lineup** · Upcoming and Sent · `new`
  - [ ] The line and its knots read as one timeline
  - [ ] Days rise in one after another
  - [ ] Opening a post slides the column and the pill left, clear of the drawer; closing brings them back
  - Checked: Filled slots open the post; Remove from Queue confirms in the pill; Show later and Show earlier add two weeks.
- [ ] **Add post** · the first free slot · `new`
  - [ ] Lands in the slot you pressed
  - Checked: Opens the composer on Queue with this Queue chosen; the new post appears in that slot and the button moves to the next free one.
- [ ] **Create and edit** · the pill, or Edit Queue · `new`
  - [ ] Adding and picking times feels quick
  - [ ] The time field opens under its day
  - Checked: + adds, Every day fills the week, Remove slot drops; time zone search works and Escape closes only the picker; an unnamed queue cannot be saved.
- [ ] **Delete** · inside Edit Queue · `new`
  - Checked: Confirms in the pill.
- [ ] **Empty** · `/queues?previewScenario=empty` · `inherits`
  - [ ] Says how to start

## 7. Logs

- [ ] **Page** · [/logs](https://worker-1.tailc861a9.ts.net:3000/logs) · `new`
  - [ ] Reads at a glance: totals, one bar chart, the list
  - [ ] Phone width: each event is one tap target, nothing pans sideways
  - Checked: Came from master and was rebuilt here. No sideways scroll at 320, 390, 900 and 1440 px, light and dark. Logs sits above Settings and hides without `logs:read`.
- [ ] **Chart** · top of the page · `new`
  - [ ] Pointing along the bars reads each period and dims the rest; clicking one zooms into it
  - [ ] Errors are the red foot of each bar; bars spring to their new heights on a range change
  - Checked: Arrows and Enter zoom too; the zoomed window shows as a pill in the search box, and removing it zooms back out.
- [ ] **Range and Live** · the bottom pill · `new`
  - [ ] The selection glides between ranges; on a phone the range is a menu
  - [ ] The Live dot turns green only while live, orange once paused
  - Checked: Sorting by duration disables Live. The preview data never changes, so arriving events were only covered by tests.
- [ ] **Search and filter** · toolbar · `new`
  - [ ] `status:failed` then Enter becomes a pill
  - [ ] The filter popup fits your screen
  - Checked: Every field narrows the list without a skeleton flash; Reset clears all. All fields visible at 1280×620 and 390×844.
- [ ] **Export and API** · toolbar · `new`
  - Checked: CSV downloads; Logs API shows the request with placeholder credentials and copies it.
- [ ] **Event** · press a row · `new`
  - [ ] The drawer says each thing once
  - [ ] Trace: bars line up, the selected step opens its summary and error
  - Checked: J and K step through events; copy, copy as cURL (API events) and filter by trace work; the trace tab only shows when there is more than one step.

## 8. API keys

- [ ] **Page** · [/api-keys](https://worker-1.tailc861a9.ts.net:3000/api-keys) · `new`
  - [ ] Sits with Logs under “Developer” in the sidebar; Create API key is in the bottom pill, inside its moving ring
  - [ ] The table reads well wide and on a phone; lifetime choices are 30, 90, 180 days and 1 year
  - [ ] The list does not blink on refresh; the copy button copies
  - Checked: Moved out of Settings → Security. The secret shows once with a copy button, focus returns to “Create API key”, Revoke asks first, and leaving is blocked while the secret is showing.

## 9. Settings

- [ ] **Section list** · `/settings` · `new`
  - [ ] Highlight glides
  - Checked: The URL changes, Back works, and on a phone the list scrolls to the active section.
- [ ] **Appearance** · `/settings?section=appearance` · `new`
  - Checked: Theme applies at once.
- [ ] **Language** · `/settings?section=language` · `new`
  - [ ] German and Vietnamese read well
  - Checked: All eight apply without reload; no clipped buttons, tabs or labels found.
- [ ] **Publishing** · `/settings?section=publishing` · `new`
  - [ ] Removing a recipient and a template works
  - Checked: Both add; an invalid email is explained.
- [ ] **Account** · `/settings?section=account` · `new`
  - [ ] Name, email and workspace are right and sign out works (there is no name field to edit)
- [ ] **Privacy** · `/settings?section=privacy` · `inherits`
  - [ ] Switches state what they share (the preview does not keep the saved choice)
- [ ] **Password and two-factor** · `/settings?section=security` · `inherits`
  - [ ] Disabling two-factor confirms clearly
  - Checked: Mismatched passwords are caught; setting up an authenticator shows backup codes.
- [ ] **Your data** · `/settings?section=data` · `inherits`
  - [ ] Workspace deletion shows its steps
  - Checked: Export downloads a JSON file; delete stays disabled until you type the workspace name.
- [ ] **Members** · `/settings?section=administration` · `inherits`
  - [ ] Change role, suspend, reactivate, remove: cannot be tried, the preview has one active member
- [ ] **Invite a member** · Members → Invite · `new`
  - Checked: A bad email is refused; a good one shows as pending.
- [ ] **Workspace** · Administration → Workspace · `inherits`
  - [ ] Seat numbers agree
  - Checked: Rename saves.
- [ ] **Transfer ownership, delete account** · same tab · `new`
  - [ ] Both require a deliberate second step (transfer is disabled with one member)
- [ ] **Audit** · Administration → Audit · `inherits`
  - [ ] Search and filters narrow the list (the preview ignores them)
  - Checked: A row expands and paging works.
- [ ] **Runtime** · Administration → Runtime · `inherits`
  - Checked: Replaying a dead letter removes it.
- [ ] **Billing** · `/settings?section=billing` and `/settings/billing` · `inherits`
  - [ ] Usage against limits reads correctly
  - Checked: The checkout return address /settings/billing opens this same section.

## 10. Outside the workspace

- [ ] **Sign in** · `/sign-in?previewScenario=signed-out` · `inherits`
  - [ ] The eye button also works on setup, invitation and transfer ownership
  - Checked: Empty fields are blocked, a wrong password is explained, the button says it is working, the eye shows and hides.
- [ ] **Forgot password, resend verification** · from Sign in · `inherits`
  - Checked: Asks for an email first, then confirms. The preview prefills the field, so clear it to see this.
- [ ] **Two-factor** · `/sign-in?previewScenario=two-factor`, sign in with anything · `inherits`
  - Checked: Switches between authenticator and backup code; Back returns.
- [ ] **Owner setup** · `/sign-in?previewScenario=first-run` · `new`
  - [ ] The picture of the app beside the form follows what you type
  - [ ] The camera glides between steps without snapping
  - [ ] The setup secret’s 32-character minimum only appears when you submit
  - Checked: Password rules are stated up front; the owner account is created.
- [ ] **Onboarding** · create the owner above, or `/welcome` · `new`
  - [ ] Each step is obvious, and you can tell what it will change before you finish
  - [ ] Naming the workspace updates the top-left corner of the picture as you type
  - [ ] Phone width: the form and the picture both read without sideways scrolling
- [ ] **Invitation** · `/invitations/accept?token=preview-invitation` (add `&previewScenario=signed-out`) · `inherits`
  - [ ] Signed out, creating the account works
  - Checked: Email is locked when signed out; signed in joins.
- [ ] **Device approval** · `/device` · `new`
  - [ ] The card widens in one step: no re-wrap or scrollbar flash
  - Checked: Typing advances, Backspace goes back, arrows move, paste fills all; Approve waits for the checkbox; Approve and Deny end on clear screens.
- [ ] **Impersonate, expired link** · `/impersonate` · `inherits`
  - Checked: Says to start again from the operator console.
- [ ] **App 404** · `/nothing-here` · `inherits`
  - Checked: One link back to Posts.
- [ ] **Boot** · hard reload any page · `inherits`
  - [ ] No white flash; the skeleton becomes the page without jumping
  - [ ] First visit: headings and buttons do not change shape as the font arrives

## 11. Operator console

`https://worker-1.tailc861a9.ts.net:8443`

- [ ] **Search** · `/operator`, search “alpha” · `inherits`
  - Checked: “alpha” finds a user and a workspace, and both open.
- [ ] **User page** · from a result · `inherits`
  - Checked: Ban and View as user ask for a reason and refuse an empty one; status, role and plan read as words.
- [ ] **Workspace page** · from a result · `inherits`
  - Checked: Suspend and Freeze ask for a reason and refuse an empty one, and empty overrides are refused; status, plan, platforms and overrides read as words. Audit and failure codes stay raw, as in the workspace audit.

## 12. Public site

- [ ] **Header** · `/` · `new`
  - [ ] Logo, GitHub stars and Get started never wrap on a phone
  - [ ] Arrow and star nudge on hover
  - Checked: At 390 px the logo, Docs, Log in and Get started stay on one line.
- [ ] **Hero** · `/` · `new`
  - [ ] Headline pills and dots sit on the line on every width
- [ ] **Walkthrough film** · under the headline · `new`
  - [ ] The camera closes in on what is being used, and the text stays readable
  - [ ] Chapters jump to the right moment and the selection follows playback
  - [ ] Phone width: the desktop film fits the screen and the zoomed moments are still legible
  - Checked: Plays in view and pauses on demand; with reduced motion it waits for Play or a chapter; no sideways overflow at desktop or phone width.
- [ ] **Features** · `/#features` · `new`
  - [ ] The count rolls
  - Checked: Picking a channel changes caption, tag and count; Add to queue fills the next slot, then “Show next week”; switching content:write off changes the response; the three panels stack on a phone.
- [ ] **Workflow** · `/#workflow` · `new`
  - [ ] Four clips: channels, compose, calendar, analytics; each shows what its text says
  - [ ] Rows rise into place once, and clips start only when you reach them
- [ ] **And the rest** · dark panel under Workflow · `new`
  - [ ] Every tile names something you want advertised
  - [ ] Tiles lift with a spring on hover
- [ ] **Open source stack, closing, footer** · `/` · `new`
  - [ ] The ASCII “Medias” assembles when you reach the footer, scatters from the pointer and springs back
  - Checked: With reduced motion it is a still word; no console errors or sideways overflow.
  - Checked: Two columns on phones; no broken link across 17 public pages.
- [ ] **Docs home** · `/docs` · `new`
  - [ ] Cards read well
  - Checked: Links resolve.
- [ ] **Docs chrome** · any guide · `new`
  - [ ] Page transition is smooth
  - Checked: Search opens, navigates and closes; the contents rail follows scrolling; a heading copies its link; the theme switch works.
- [ ] **Docs on a phone** · any guide · `new`
  - Checked: Menu and contents open and close; no guide scrolls sideways at 320 px.
- [ ] **API keys and SDK** · `/docs/api-keys` · `new`
  - [ ] Reads well; names match the app
  - [ ] Code blocks scroll inside themselves and Copy copies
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
  - Checked: Links home.

## 13. Cannot be opened in the preview

- [ ] **Impersonation banner** · needs a real operator session · `untouched`
- [ ] **Crash screens** · needs a thrown error · `inherits`
- [ ] **Emails** · plain HTML in `packages/auth`, which is backend and was left alone · `untouched`
- [ ] **DevBox** · developer tool, never shipped to users · `inherits`
