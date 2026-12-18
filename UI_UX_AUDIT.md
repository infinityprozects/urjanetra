# Urja Netra UI and UX audit

**UI 6/10 · UX 6/10.** The interface works best for an operator who knows which tool to open. First-time users must choose among ten destinations before they understand the site, its current state or the decisions available to them.

## Method

Reviewed all 11 local routes in Chrome with a disposable three-room site at 1440 × 900 and 390 × 844. Examined navigation, headings, control counts, tables, viewport overflow and application source. Visually inspected desktop Overview and historical Twin, and mobile Reverse Budgeting and Settings. The initial measurements preceded the feature changes in this release. These are expert heuristic ratings. No user study, assistive-technology session or WCAG conformance assessment was conducted.

## Ratings by page

| Page | UI | UX | Strongest element | Most important improvement |
| --- | ---: | ---: | --- | --- |
| Landing | 6 | 6 | Get Started and Try Demo give visitors two clear entry points. | Show an example building and energy decision in the hero. Ten workspace destinations compete with the entry actions. |
| Authentication | 6 | 7 | Labeled inputs, password recovery, error feedback and a demo path. | Use a simpler public header and keep the signed-in identity from overflowing on narrow screens. The signed-in page measured 393px on a 390px viewport. |
| Setup | 6 | 7 | The three named steps make progress and the launch action understandable. | Put a short review of rooms, schedules, assumptions and tariff immediately before launch. Keep the layout editor optional. |
| Overview | 6 | 6 | Four consistently labeled cards and room-level drill-downs. | Lead with the incident or action requiring attention. Move the run UUID into details and identify which tariff prices the displayed cost. |
| Digital Twin | 7 | 6 | Paired maps, readable units and numeric alternatives support comparison. | Bring the maps and their shared timeline into the first desktop viewport. At 900px height the historical view devoted nearly the entire screen to navigation, controls and the totals table. |
| Energy Intelligence | 7 | 7 | Five named sections, room selection, a prior-day comparator and reported model errors. | Lead each section with one interpretable result, then make the technical evidence available below it. |
| Investigations | 6 | 7 | Evidence, next checks and case history follow the operator’s task. | Keep ownership, current status and the next permissible action together across queue, detail and technician views. |
| Optimization | 6 | 5 | Explicit previews and numerical schedule comparisons make approvals understandable. | A new site opens on an empty replay list. Give the first visit an actionable choice between planning for a budget, capacity limit or deadline. |
| Simulation Lab | 6 | 6 | Clock state, speed and event controls make the simulation reproducible. | Show one guided sequence from injection through detection and investigation, with expected virtual time to the next observation. |
| Billing & Reports | 6 | 7 | INR values, tariff controls, billing cutoff and the link to Reverse Budgeting support reconciliation. | Make the largest bill driver and schedule effect visible before detailed reconciliation and export controls. |
| Settings | 5 | 5 | Explicit labels and editable room geometry make the configuration inspectable. | A three-room site already presented 48 controls. Use a room selector and a focused editor, keeping save state visible. |

## Changes ranked by operator impact

1. **Recover the first screen on phones.** Ten global links wrap across rows. The ordinary workspace heading began 212px from the top on mobile; Optimization began 304px down after its second navigation row. Use a compact workspace menu, keep the current page visible, and move secondary tools into a local chooser. Verify at 390px and 200% zoom.
2. **Make the next decision obvious.** The default Optimization page had no action buttons in the main region on a new site. Start from the user’s goal and retain saved replays as a destination. Check that a new user can reach a budget preview without visiting Investigations.
3. **Put high-value evidence where the decision happens.** Keep both Twin maps and time control together. In Billing and Overview, display the simulation cutoff, tariff basis and impact next to the figure they explain.
4. **Reduce editing and navigation effort.** Give Settings a room list and focused editor. Give Investigations shared operator/technician context with distinct permissions. Verify focus after saves, validation failures and route changes using a keyboard and screen reader.

The existing skip link, visible keyboard focus, table captions and room-selection fallback are worth retaining. Remaining accessibility checks include screen-reader announcements during playback, keyboard-only geometry editing, zoomed layouts, touch target sizes and contrast measurements.
