# Urja Netra UI/UX design handoff

Urja Netra is an energy simulation workspace for a site operator. The user monitors rooms, investigates abnormal demand, push and cpreviews a correction or operating plan, and compares the simulated outcome. Use one continuous site and run throughout a walkthrough so the room, timestamp, evidence and result stay recognizable.

The app has **11 product pages**. The current build and routes establish the available content and actions. The layouts in this handoff are proposed design arrangements. The team can change visual grouping, controls and emphasis while preserving the flow and supported actions.

[Open local app](http://127.0.0.1:3000/) · [Open production app](https://urjanetra.vercel.app/) · [Local landing concepts](http://127.0.0.1:3000/concepts) · [Existing UX audit](UI_UX_AUDIT.md) · [Implementation status](IMPLEMENTATION_PROGRESS.md)

## 1. Product map and user context

| Area | Page | Route | Purpose |
| --- | --- | --- | --- |
| Public | Landing | `/` | Explain the product and offer sign-in, setup or an isolated demo. |
| Public | Authentication | `/auth` | Sign in, create an account, recover access or continue to the demo. |
| Onboarding | Organization Setup | `/setup` | Create or review a saved simulated site from a sector preset. |
| Workspace | Overview | `/workspace` | See room readings, active alerts and approved simulation changes. |
| Workspace | 3D Digital Twin | `/workspace/twin` | Inspect rooms, replay history, see forecasts and compare scenarios. |
| Workspace | Energy Intelligence | `/workspace/intelligence` | Explore demand, estimated appliance groups, fingerprints and model performance. |
| Workspace | Investigations | `/workspace/investigations` | Review meter evidence, apply a simulated correction and manage cases. |
| Workspace | Optimization | `/workspace/optimization` | Review corrective replays and plan schedules, budgets or capacity allocations. |
| Workspace | Simulation Lab | `/workspace/lab` | Control the simulation clock and inject events. |
| Workspace | Billing & Reports | `/workspace/billing` | Estimate costs, edit tariffs, reconcile a bill and export a summary. |
| Workspace | Settings | `/workspace/settings` | Edit site identity, rooms, equipment, schedules and floor layouts. |

Investigation detail, the technician inbox, 3D modes, blueprint review and planning tools are **views within these pages**. The four `/concepts` routes are visual references. The actual homepage remains `/`.

| User or source | What the design should communicate |
| --- | --- |
| **Signed-in site owner** | One configured site per account today. They can edit it, operate its persistent simulation, review and approve plans, and manage technicians. |
| **Signed-in technician** | They open **My assignments**, inspect the assigned evidence and report findings. A technician assignment is permission to view that case. It carries no owner controls or case financial totals. |
| **Campus demo visitor** | Try Demo opens a separate, browser-scoped campus simulation without sign-in. It has a preset classroom story, clock controls, supply cuts and demo tasks. |
| **Public sector preset** | Overview and some Twin modes can read a public education, residential, industrial or commercial preset. Visually identify the preset and guide actions that require a site or an active demo run. |

## 2. End-to-end flows to prototype

1. **Create a site** · Landing → Get Started → Account → Setup → Launch dashboard → Overview. On a return visit, the same account can open its saved site directly.
2. **Investigate and save a correction** · Lab → select room and schedule an after-hours load → Overview alert → Investigation evidence → Preview corrective action → Apply in simulation → Optimization before/after → 3D replay. Keep the room, time window and link back to the source case visible.
3. **Plan and approve an operating change** · Overview or Twin forecast → Optimization → provide constraints → preview the proposed change → approve → return to live Twin or Overview to see the approved plan. For budget planning, enter from Billing with the same tariff and cutoff.
4. **Assign and resolve a case** · Site owner registers a technician → assigns the case → technician opens My assignments and submits findings → owner reviews the findings and matched replay → owner verifies, closes as inconclusive or reopens.
5. **Import a floor layout** · Setup or Settings → select existing room and floor → upload plan and choose a PDF page → review or draw an outline → enter the drawing width in metres → assign outline to room → save → inspect the floor in the live Twin.
6. **Reconcile a bill** · Billing & Reports → upload text PDF or enter fields manually → review extraction → confirm applicable checks → reconcile → inspect discrepancies → correct and rerun. Keep uploaded bill values and site simulation estimates distinctly labeled.

## 3. Layout system

The current app uses a shared top header. For the redesign, use a slim public header and a persistent workspace sidebar on desktop. This is a navigation proposal for the existing routes.

| Shell | Desktop arrangement | Mobile arrangement |
| --- | --- | --- |
| Public | Wordmark left. Sign in and Try Demo right. Put the main call to action in the page content. | Wordmark and one visible entry action. Put secondary links in a compact menu. |
| Setup | Center the form in an 8-column content area. Place a stepper above, optional preview beside complex steps, and Back/Continue at the bottom. | Single-column flow, short step label and a stable action area. Optional sections collapse without losing edits. |
| Workspace | Suggested 216–240 px sidebar. Main area uses a 12-column grid, about 24 px gutters at a 1440 px reference frame. Put context and actions above the content. | Use a labeled workspace menu and current-page heading. Keep a compact site/source line. Stack in reading order at 390 px and avoid page-wide horizontal scrolling. |

**Suggested sidebar grouping**

- **Monitor** · Overview and 3D Digital Twin.
- **Analyze** · Energy Intelligence and Investigations.
- **Plan** · Optimization and Billing & Reports.
- **Operate** · Simulation Lab and Settings.
- Account access in the shell footer or account menu. Give technicians a direct path to My assignments.

**Workspace content order**

1. **Context** · Site or demo name, active page, source, and virtual date/time where relevant. Show clock running/paused and speed when they affect the view. Keep a run ID accessible in details.
2. **Primary action or decision** · Give the screen one prominent next action, such as Investigate, Preview or Approve. Keep the decision readable before secondary navigation and metrics.
3. **Main evidence** · Site KPI row, chart, map, queue, result or editor according to the page’s primary job.
4. **Details and recovery** · Numeric tables, assumptions, secondary controls, history and context-specific retry or next steps.

Use a desktop **8 + 4** split for evidence and actions, **7 + 5** for map and inspector where useful, and **6 + 6** for paired views. Use shared scales and units in paired charts. At 390 px stack comparison cards in the same order and keep one shared comparison control visible. On a narrow screen, put dense tables in labeled scroll containers or show a summary with a detail view. Maintain logical keyboard focus order.

Use one visual system across the workspace. The landing concepts in [LANDING_DESIGN.md](LANDING_DESIGN.md) offer alternatives for visual direction. The operational hierarchy should depend on readable labels, numbers and status rather than decorative elements.

## 4. Page specifications

### 1 · Landing · `/`

**User question** · What can I do here and how do I try it?

**Desktop order** · Public header → hero in a 6 + 6 split → product walkthrough → four sector presets → final entry action. Left hero column contains a concise promise, Get Started and Try Demo. Right column can show a real product view such as a room map with one alert, or a labeled illustrative concept. Use the story from room readings to action and simulated outcome as the walkthrough.

**Include** · The four sectors are education, residential, industrial and commercial. Explain the no-account campus demo and the saved-site path. Current landing includes links to Overview, Lab and Investigations. A redesign can present those as a short product tour before entry.

**Mobile** · Put headline and entry actions before any illustration. Use stacked or two-column sector cards. Preserve Quick Demo access without a large visual pushing it down.

**Primary actions and states** · Try Demo goes to the campus Lab. Get Started goes to setup and prompts for sign-in when needed. Show a concise transition state if the demo is loading.

### 2 · Authentication · `/auth`

**User question** · How do I access or recover my site?

**Desktop order** · Public header → centered form → secondary mode links → Try Demo. Give sign in, registration and recovery the same card position. In signed-in mode show the account identity, Open dashboard, Open site setup and Sign out.

**Include** · Email and password as applicable. The reset request takes email; the recovery form sets a new password. Keep the field label and error together. Link to account creation and password reset without leaving the route.

**Mobile** · Fit the form and action at 390 px. Allow long email addresses to wrap. Preserve visible focus and browser password manager support.

**States** · Loading account, submitting, invalid credentials, confirmation or reset instructions, configured recovery, and auth unavailable. The interface should communicate what the user needs to do with an email and where they return afterward. Email delivery verification remains open; avoid promising instant receipt.

### 3 · Organization Setup · `/setup`

**User question** · How do I get my site producing simulated readings?

**Step 1 · Site details.** Name and location. If the account already has a site, show it clearly. Offer the optional import of a prior browser draft when it exists.

**Step 2 · Sector preset.** Four selectable preset cards showing the sector, preset name and room count. Show one selection. Display an inline warning if changing the sector would replace the draft rooms.

**Step 3 · Rooms, equipment and layout.** Left desktop column should list rooms. The main column shows the selected room’s name, schedule and equipment groups. Show standby and additional scheduled kW beside each equipment group. Allow room and equipment edits, preset or custom operating windows, and optional layout or blueprint work. Add a compact launch summary with site name, sector and room count. The existing editor and blueprint workflow are shared with Settings.

**Mobile** · Use an explicit selected-room control, collapsible equipment and optional geometry. Back and Continue or Launch dashboard stay discoverable after long edits.

**States** · Loading preset, invalid field, overlapping time windows, no layout, upload review, save error and launch in progress. Preserve draft values on Back and recoverable save errors. Presets work today. Plain-language configuration and equipment or timetable extraction are future scope.

### 4 · Overview · `/workspace`

**User question** · What needs my attention at this site right now?

**Desktop order** · Header with site, source and clock → current alert or top action → metric row → usage and room breakdown → applied plans and supporting details. Use an 8 + 4 split for today’s hourly demand and recent alerts when both are present. Put room readings and approved changes below that first view.

**Include** · Current load in kW, energy today in kWh, estimated cost today and today’s peak in kW. Today’s hourly table has hourly average demand and energy, with the in-progress hour marked. Room rows show name, current demand and energy today. Recent signed-in alerts show room, alarm type, observed average and duration and link into Investigations. Approved schedules and capacity plans show their window and status. Link to live Twin, Lab or Settings and preserve source context. The source selector offers the configured site, campus session and public sector presets.

**Mobile** · Keep the top alert and its action close to the header. Use a compact metric grid and readable room list. Show an hourly chart with a table fallback.

**States** · No configured site, campus demo without a started run, no alerts, paused clock, latest data unavailable, last known data, and partial hourly interval. The current Overview estimate is labeled with the demo tariff. A saved-tariff cost figure here requires engineering support. Keep month-end projection in Billing unless a matching Overview value is provided.

### 5 · 3D Digital Twin · `/workspace/twin`

**User question** · Where did demand change, when, and what was different in the comparison?

**Shared desktop structure** · Site/source and mode controls → floor and room controls → map or paired maps → shared time control → selected-room and numerical evidence. Consider keeping timeline controls next to the maps while the data table scrolls. A single view can use a map at left and an inspector at right. Paired views use equal panels and synchronized selection.

| Mode | Controls and content |
| --- | --- |
| **Live** | Current virtual timestamp, source, floor, room list and selected room. Render saved geometry when available. Show room kW, relative demand colors and a text/table fallback. Link to history, forecast, saved replays and floor editing. |
| **Past / Energy Time Machine** | Start and end in IST, latest/previous/next window, and comparator. Signed-in users can compare with the original schedule or the run without injected demand. Show two maps, a five-minute timeline with playback, whole-window kWh/cost/peak/work totals, selected-room equipment and interval readings. Maximum 24 hours per request within the current simulation month. Label earlier reconstructed intervals. |
| **Forecast** | Next 24 full hourly slots, single shared hour player, room demand and site average, peak navigation, forecast accuracy and a common heat scale. Mark forecast values as estimates. |
| **Optimized future** | Choose flexible room, delay up to six hours and objective of peak or energy cost. Show current and proposed maps, one hour scrubber, what moves, projected peak/kWh/cost and approval. Operational Scheduling links to this same tool. |
| **Corrective replay** | Matched original and corrected rooms, shared timeline, room load versus threshold and supporting readings. Show the room or footprint recorded with the replay. Link to the source investigation and Optimization comparison. |
| **Relocation preview** | Show origin, destination and proposed start, and keep protected loads and the capacity limit visible in the related plan. Campus relocation has a dedicated view; signed-in allocations use the paired interval maps in Optimization. |

**Mobile and accessibility** · Keep one time/floor control for both sides. Stack maps or offer a baseline/proposed switch that preserves the time and selected room. Provide an always-available room list or readings table, visible selection/focus and a usable view when WebGL is unavailable. Include units and a heatmap legend. Mark example geometry as illustrative.

### 6 · Energy Intelligence · `/workspace/intelligence`

**User question** · What drives demand and how much can I trust the analysis?

**Desktop order** · Site/source and meter scope → five analysis tabs → lead finding and primary chart → detail and methodology below. The signed-in meter selector supports whole site or one room. Keep tab selection separate from meter scope.

| View | Main design content |
| --- | --- |
| **Consumption** | Latest power, recent energy and peak. Compare hourly observed demand with previous day and matched normal, with a readable legend and chart/table pairs. |
| **Virtual submetering** | Estimated equipment-group loads with latest kW, last-day kWh, and an always-visible Unknown residual. Show group errors and calibration support with estimates. |
| **Fingerprints** | Group selector, recent 24 hours versus previous 24 hours and matched normal. Show startup rises, cycles, active duration and load intensity. Make the strongest change easy to spot, with supporting evidence below. |
| **Forecasting** | 24h hourly demand view and 7/30-day daily outlooks where supported. Show horizon, forecast origin, expected peak, applicable demand-limit controls, and hourly or daily table. Campus predicted alerts link to its Lab. |
| **Model performance** | Site synthetic calibration and chronological holdout, forecast versus simple baseline with MAE/RMSE/WAPE, and the separate measured household submetering benchmark. Put source and time range beside every score. |

**Mobile and states** · Use a scrollable tab row or compact view switcher plus one scope selector. Show loading by section, missing completed intervals, no valid score, and retry. Unknown is a reported group. Show error numbers as errors, with direction and units, rather than confidence percentages.

### 7 · Investigations · `/workspace/investigations`

**User question** · What happened, what can I do, and who is following up?

**Queue** · Search and filter by case status. Rows include incident, room, detected time, severity, estimated excess, status, and technician. A related case link shows recurrence. On desktop, the queue can sit to the left of a case detail or be its own view on this route. Provide an empty state with Lab as the next action.

**Case detail order** · Incident title, room, timestamp, status, assignee and primary action → evidence readings with observed load and expected standby or normal → likely causes and recommended checks → before/after corrective preview → timeline and case updates. Show estimated excess and simulated savings only in the owner workflow. Selecting **Apply in simulation** navigates to the saved Optimization comparison. Show the existing replay link on return.

**Workflow and permissions** · Detected → Investigating → Assigned → Action applied → Verified and closed. A case may be inconclusive or reopened. Offer only currently valid next actions. Owners can choose a registered technician, record findings and review case history. Technician views are **My assignments** and **Manage site technicians**. The former shows an account ID, assigned room evidence, checks, progress/findings, note and submit controls. The latter lets an owner register or remove a member by account ID. Technician evidence excludes case financial totals. Campus demo named tasks are a separate workflow.

**Mobile and states** · Use queue cards that open a full-width detail. Keep room, status and next action together. Include no cases, no assigned work, stale case after concurrent update, missing replay, save success and inaccessible case. Refresh only the affected case where possible.

### 8 · Optimization · `/workspace/optimization`

**User question** · Which change can I safely preview and approve for this simulation?

**Desktop order** · Site and scope → four tools → inputs → computed comparison → approval → saved history. For planning tools use a 4 + 8 split where useful, with constraints on the left and plan/evidence on the right. Keep table rows and side-by-side maps readable at full width when needed. A first-time empty state can route users to a budget, capacity or schedule task.

| Tool | Form, result and next action |
| --- | --- |
| **Corrective replays** | Select saved replay; compare original and corrected energy, peak, costs and time above threshold. Show matched intervals with applied tariff and simulated reduction. Links to source investigation and 3D Twin. |
| **Power rationing & relocation** | Start and duration in IST, available kW, per-room flexibility, priority, headcount, seating, allowed destinations and latest finish delay. Preview feasibility, protected loads, remaining shortfall or reason, before/after peak, served work, proposed schedule and interval maps. Approve allocation, discard, inspect approved history. Distinguish proven infeasibility from a search that did not finish. |
| **Reverse budgeting** | Monthly target in INR, estimate cutoff and saved tariff context, then pick flexible rooms and their individual deadlines. Show current estimate, target, projected cost, shortfall, schedule moves, and change in cost. One approval may apply multiple shifts. Link to Billing using the same cutoff. |
| **Operational scheduling** | Shared Optimized Future tool. Choose a room, delay and objective, preview one shift, show matched hour/totals, then approve and show the result in the live Twin. |

**Mobile and states** · Use input → result → approve order. Lead with feasible, infeasible, incomplete or already within budget. Show what changed before the approval button. Keep edits on recoverable errors. For stale plans, prompt the user to refresh the preview before approval. Label an approved plan as applied to the simulation and keep room/timestamp identifiers visible in history.

### 9 · Simulation Lab · `/workspace/lab`

**User question** · How do I run an exercise and reach the result?

**Desktop order** · Site or demo context → prominent simulation clock with Pause/Resume and 1×, 10×, 60×, 1440× → room scenario form → event queue → links to Overview/Investigations or the demo forecast. Suggested 7 + 5 split for scenario form and event queue. Show virtual start/end and status.

**Include** · Signed-in site opens its existing run, with room selector for **Schedule after-hours load** and **Simulate rising demand**. The first waits until the next off-hours window and produces an alert after three qualifying five-minute intervals. The second uses scheduled load and takes six completed scheduled intervals to flag the scenario. Campus demo starts its own run, supports a campus supply-cut exercise and the classroom event, and shows meter/forecast alerts and related links. Current load and energy can summarize the run. Choosing a room does not schedule anything until the user confirms the action.

**Mobile and states** · Put clock and state first, then room/action and timeline. Keep queued/active/ended text visible. Include no site, demo waiting to start, paused, scheduled in the future, already scheduled, and no operating window. Explain that advancing simulation time is what moves events forward. Reset and more event types are future scope.

### 10 · Billing & Reports · `/workspace/billing`

**User question** · What does my simulated month cost, which price was used, and what does the uploaded bill show?

**Desktop order** · Site and cutoff → month-to-date and projected month-end figures → breakdown, approval savings and export → tariff editor → bill review → verified savings destination. Use one prominent estimate and one secondary comparison. Compact estimate sections can sit beside the current tariff summary. A proposed subnavigation can expose Billing, Bill Forensics and Savings without adding top-level pages.

**Include** · Monthly energy and cost breakdown with completed versus forecast use, and before/after approved shift estimates when present. Controls to refresh the cutoff, export bill CSV and open Reverse Budgeting. Tariff fields are regular rate, optional reduced rate, start and end in IST, and Save tariff. A reduced window can cross midnight. Text PDFs can prefill fields. Review dates, energy units, charges, taxes/adjustments, totals, meter readings and multiplier when available. Confirm which checks apply and show match, review difference or skipped with billed versus calculated values. File upload accepts PDF, PNG or JPEG up to 5 MB; provide manual entry if extraction is empty. Campus task-linked savings are available. Signed-in corrective replay savings are in Optimization.

**Mobile and states** · Stack estimate and tariff. For long bill forms group editable fields, use inline validation, then put results after the reconcile action. Include OCR unavailable/partial extraction, discrepancy cleared, no demo run where required, save pending and calculation unavailable. Uploaded bills are review inputs; platform estimates should be labeled simulated. Consolidated signed-in savings and durable bill storage are future scope.

### 11 · Settings · `/workspace/settings`

**User question** · How do I keep my saved rooms, equipment, schedules and layout accurate?

**Desktop order** · Site identity section → room list + focused editor → optional floor editor → save/discard. Use a narrow room rail with the selected room editor as the main panel. Separate identity, equipment/schedules and geometry visually without forcing users through setup again.

**Include** · Site name/location, existing rooms, room name and operating schedule, equipment groups and standby/additional kW. Custom schedules use five-minute IST boundaries. The layout tool selects room and floor, places or resizes its footprint on a metre grid, and can review polygon vertices. Blueprint import accepts an image or PDF, supports selecting a page, detecting candidate outlines or manually tracing one, and requires scale and a room binding. Save or discard drafts. Use the same room editor in Setup.

**Mobile and states** · Use a room selector and collapsible editing groups. Keep Save changes available after long layouts. Show unsaved state, overlap or invalid polygon, empty outline detection with manual tracing, upload processing, saved confirmation, and concurrent change recovery. Technician membership lives under Investigations. Broader organization roles, alert policies and multi-site administration remain future scope.

## 5. Shared interaction and content rules

| Pattern | Design requirement |
| --- | --- |
| **Source and units** | Show `kW` for demand, `kWh` for energy, `₹` for cost, `₹/kWh` for tariff, and `IST` on timestamps. Use the same precision in paired values. Distinguish simulated meter readings, forecasts, proposals and approved changes. |
| **Timeline and maps** | Both sides of a comparison display the same time, floor/room selection, legend and scale. Use labels for high load, protected load, moved activity and unavailable data. Provide an equivalent list or table. |
| **Decision and approval** | Group the input assumptions, computed impact and primary approval. Show the resulting simulation scope and window before approval. A stale preview needs a fresh calculation. Disable duplicate submits and show the saved state and link. |
| **Empty and errors** | Use a recovery action that matches the cause. Examples include Create a site, Start demo run, Select a room, Correct the upload, Sign in, Retry, or Review a fresh plan. Keep form values after recoverable failures. |
| **Loading and updates** | For a source change, show loading in the affected panel. For a poll failure, mark last readings as stale if still shown. Keep preview/calculation progress distinct from saved or approved status. |
| **Upload** | Show accepted format, selected file and page where relevant, processing state, editable draft, validation and explicit save. Blueprint outlines bind to an existing room. Bill extraction should allow correcting missing or wrong fields. |
| **Accessibility** | Keep labeled controls, keyboard access and visible focus. Include text status with color, numeric alternatives for charts/3D, reduced-motion playback behavior and readable contrast. Check mobile at 390 px and zoom at 200%. |

## 6. What to hand back for implementation

- **Figma file structure** · Foundations and components, public/onboarding, workspace core, specialist views, states and mobile.
- **Desktop and mobile reference frames** · 1440 px and 390 px. Start with the workspace shell and the complete after-hours journey. Carry those decisions into planning, technical analysis and settings.
- **Clickable flows** · Cover the six journeys above. Add a feasible vs. infeasible plan, a technician vs. owner case, and an upload correction example so interactions are specified beyond the happy path.
- **Component variants** · Site/source header, status badges, KPI row, split evidence view, queue row, tariff and capacity forms, shared timeline, floor/room inspector, approval bar and error/empty/loading patterns.
- **Annotations** · Identify each component's source/context, primary and secondary actions, responsive order, embedded view, and behavior on submit or retry. Mark proposed behavior that needs engineering support.
- **Sample data** · Reuse one site with three rooms such as Classroom, Lab and Library. Use separate example timestamps for historical observations, forecast and approval. A recorded production smoke test had a simulated corrective result of 0.78 kWh and ₹9.94 at ₹12.75/kWh. Show it as a labeled test example. Calculate the displayed result from the active run.

For implementation questions, use the [verified progress log](IMPLEMENTATION_PROGRESS.md). For current navigation friction and responsive issues, use the [UI/UX audit](UI_UX_AUDIT.md). For visual direction and existing concepts, use the [landing design guide](LANDING_DESIGN.md).
