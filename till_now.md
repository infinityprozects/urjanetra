# Urja Netra teammate handoff

## What works today

- **Public demo and signed-in sites.** Try Demo opens an isolated campus run. Signed-in users create and reopen a site, edit rooms, equipment and schedules, and use a persistent simulation shared by Overview and Lab.
- **Investigations.** After-hours events create cases from observed readings. Auto-Triage groups repeats by room and alert type, shows per-occurrence evidence and suggested checks, and prepares a corrective replay for approval. Signed-in cases support technician assignments and findings.
- **Digital Twin.** Present, Past, Forecast and Optimized share the same building geometry for a site. Visual layers distinguish observed demand, historical readings, forecast hotspots and proposed changes. Education, residential, industrial and commercial presets have distinct layouts.
- **Optimization.** Power rationing and relocation, reverse budgeting, corrective replays, and operational scheduling are available. Find a plan searches rooms over the next 24 forecast hours for one complete operating window to delay. It can minimize peak or cost, and can show the best achievable peak and shortfall against a limit. Signed-in users can approve an eligible simulated change.
- **Billing and setup.** Billing uses configurable tariffs and has bill extraction and reconciliation, savings evidence and reports. Setup and Settings accept reviewed blueprint outlines. [Synthetic sample files and expected results](samples/README.md)

## Run it locally

Follow the environment and Supabase instructions in [README.md](README.md). The backend needs Python 3.12 or newer and its existing Supabase settings for persistent runs. Keep the secret key in the backend environment. Run FastAPI on port 8000 and Next.js on port 3000.

1. Open [Try Demo](http://127.0.0.1:3000/workspace/lab?scope=demo). Schedule an after-hours classroom load and advance the simulation at 1440× until an alert appears. Let the event finish and repeat it to test grouping.
2. Open the alert from [Overview](http://127.0.0.1:3000/workspace?scope=demo). Review the readings and suggested checks. Approve the simulated fix and reopen the saved comparison.
3. Open [Find a plan on the education preset](http://127.0.0.1:3000/workspace/twin?view=optimized&source=education). Leave **All rooms** selected. Try a peak limit of 0 kW for a shortfall, then use a limit above the current projected peak for an already-met target.
4. Switch the Twin between Present, Past, Forecast and Optimized. Repeat with a different sector using the source picker on Present. Sign in and use [Operational scheduling](http://127.0.0.1:3000/workspace/optimization?view=schedule) for approval against a saved site.

## Verification and next checks

- The local frontend API verified repeat-case grouping and saved replay retrieval. All 16 Twin mode/preset routes responded, and room IDs matched across live, history, forecast and optimized data.
- Find a plan passed local API checks for achievable, unreachable and already-met goals, including reproducing the proposed change for the selected room. All 81 backend tests and the frontend type check passed.
- Verify the 3D scenes, room switching and approval clicks in a browser. Exercise Find a plan as a signed-in owner, refresh, and check that the approved shift appears in Present. The new flow has no recorded production verification yet.

[Implementation progress and remaining work](IMPLEMENTATION_PROGRESS.md) · [UI/UX handoff](UI_UX_DESIGN_HANDOFF.md)
