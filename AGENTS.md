# AGENTS.md — Codex project instructions

Use this Git repository as the entire Urja Netra workspace. Read the opening sections of [PROJECT-CONTEXT.md](PROJECT-CONTEXT.md) first. Consult its research appendix as needed. Keep new work, including research and generated files, within this repository. Use the parent Srujan archive only for reference. Follow the current user request for the scope of each task.

You are an implementation agent for Urja Netra. This self-contained file contains the complete project specification and working agreement. Place it in the repository root. Read it before modifying code. Treat the latest explicit team instruction as authoritative if it updates this brief. Inspect existing work before creating or changing files. Use the repository's actual commands and environment; do not assume the project is empty. In a two-agent workflow, agree ownership boundaries and shared contracts rather than overwriting teammates' files.

Primary task: build the working product within the 10-hour constraint, using the brief below. Start with a vertical slice, implement incrementally, run tests, and preserve the agreed feature scope. Report real blockers and limitations. Do not merely produce another plan.

---

# URJA NETRA — canonical implementation brief

Version 1.0 • PS04 • Srujan hackathon • Build budget: 10 hours, two developers

This is the product and engineering context for the repository. It consolidates all decisions made during ideation. Treat it as the baseline for implementation; detailed schema and API choices below are recommended implementation contracts, not previously implemented code. Preserve existing working code and communicate material deviations. This is a hackathon prototype, not a production building-control system.

## 1. Objective and problem statement

PS04 asks for an AI-based smart energy monitoring and consumption prediction system that simulates smart electricity meters across multiple rooms, buildings or departments. It must continuously generate and monitor readings, identify abnormal patterns and excessive usage, compare locations, alert on configurable limits, forecast future demand from historical readings, estimate monthly bills with configurable tariffs, identify energy-intensive areas and provide intelligent recommendations. No physical meter or IoT hardware is required.

**Urja Netra (ऊर्जा नेत्र)** is a software-based energy management and optimization platform that helps an organization monitor, predict, investigate, optimize and verify electricity usage. Make it actionable: users should understand where energy goes, why it deviates, what change is feasible, what it would save, and whether the change worked in simulation.

Supported sectors: residential buildings, educational institutions, industrial facilities and commercial facilities. All four must have working sector-specific presets and share the same core engine. A university is a convenient demo/validation case, not the only target. Do not claim that simulated savings, fault diagnosis, industrial NILM or blueprint extraction are validated in actual buildings. Use explicitly labeled measured public data where available and distinguish it from synthetic readings and projected results.

## 2. Scope and acceptance (13 features)

All 13 are in scope. The first ten are the main product scope; the final three are originally bonus features but the team intends to implement them too. Build a thin coherent end-to-end version of each before deepening any one. The three additional enhancements (fingerprinting, 3D time machine, operational relocation) are mandatory parts of their parent features.

| ID | Feature | Minimum working behavior |
|---|---|---|
| F01 | Virtual submetering (NILM) + energy consumption fingerprinting | Infer category/appliance-group loads from aggregate meter time series, with estimated values, evidence/confidence, unknown residual and error against hidden ground truth. Learn normal startup profiles, cycles, duration, load and efficiency trends; detect sustained deviations accounting for operating conditions. |
| F02 | Counterfactual AI + 3D Energy Time Machine | Replay past, inspect present, forecast future, preview optimized future, with a synchronized timeline and baseline/optimized comparison using the same conditions and initial state. |
| F03 | Intelligent power rationing + operational relocation | Given limited available power and activity/room constraints, propose feasible allocation, defer flexible loads and move compatible activities when useful; protect critical loads, deadlines, equipment and capacity constraints. Show relocation visually. |
| F04 | Reverse budgeting & scheduling | User enters budget; engine proposes a least-disruptive set of schedule/equipment changes, estimates costs/savings, and reports infeasibility when target cannot be met. |
| F05 | Autonomous energy investigation | Rank plausible causes using available observations, context and trends; link evidence, estimate costs, suggest actionable checks, and support technician confirmation. Detect gradual inefficiency as well as spikes. |
| F06 | Virtual IoT smart meters | Continuous logical simulation across organization/location hierarchy, realistic load profiles, faults, environment and operating context. |
| F07 | Centralized live dashboard | Live power, energy, bills, peak, location breakdown, history, forecast, alerts, priorities and filters. |
| F08 | AI demand forecasting | Train on time series; provide future demand and likely peaks with uncertainty/limitations, time-based evaluation and simple baseline comparator. |
| F09 | Anomalies and smart alerts | Threshold violations, contextual abnormality, persistent deviations and predicted limit breaches, with deduplication and severity. |
| F10 | Dynamic billing and recommendations | Configurable rate(s), monthly projection, energy-intensive areas, optional configured fixed/demand charges and action recommendations. |
| F11 | Electricity bill forensics / Energy Time Machine | Upload PDF/image, extract bill fields, review and reconcile arithmetic/consumption/tariff discrepancies where information exists. Explain cost changes with evidence, unknown remainder and caveats. |
| F12 | Verified savings and accountability | Assign corrective tasks, track status and compare simulated/observed outcomes to an adjusted baseline; label model-based counterfactual estimates correctly. |
| F13 | Simulation Lab / Chaos Mode / stress testing | Judges inject events, control speed, pause/reset isolated scenarios, compare baseline with optimized, and evaluate detection/forecast/allocation performance. |

USPs to emphasize in demo: virtual submetering/fingerprints (technical), 3D time machine (visual), power rationing and relocation (operational), reverse budgeting (business), autonomous investigation and verified feedback (day-to-day usefulness). Chaos Mode is the memorable demonstration. Do not use precomputed fixed verdicts or hardcoded savings as a replacement for running these features.

## 3. Confirmed implementation stack and restrictions

- Frontend: Next.js (App Router recommended), TypeScript, Tailwind CSS, shadcn/ui, restrained Framer Motion, Recharts, Three.js via React Three Fiber and Drei. Deploy on Vercel.
- Primary persistence, accounts, file storage and live changes: Supabase PostgreSQL, Auth, Storage, Realtime. Supabase Cron is an optional lightweight scheduler. No second database or TimescaleDB requirement.
- Backend: Python FastAPI (one modular service), NumPy, Pandas, scikit-learn, XGBoost where feasible, OR-Tools, Pydantic; Render free web service for deployment. PyMuPDF + optional Tesseract/OCR; Gemini multimodal + optional OpenCV for blueprints. Open-Meteo optional for weather; offline seeded weather always works.
- Gemini is preferred LLM, then OpenAI, then Claude, only if free access is actually available. Chat subscriptions are not API credits. Do not activate paid plans or incur API charges; no LLM required for core numerical logic. Disable paid fallback by default, use capped calls, cache and rule-based fallback. Never commit API keys. Do not send confidential plans or bills to third parties without explicit user consent.
- Only two developers for a 10-hour hackathon; AI-assisted coding is expected. Keep dependencies small, avoid microservices, queues, expensive maps or complex model training pipelines, heavy 3D assets. Deploy early. Render free can sleep/restart; Vercel request handlers are time-bounded. Do not assume a free always-on Python daemon. The application must recover the logically continuous simulation after idle time.
- Backend service may be called through a server-side Next.js proxy or directly using a validated Supabase access token and restricted CORS. Pick one consistent path; server-only credentials must remain on server.

## 4. System architecture

Eight cooperating modules:
1. Infrastructure management (tree, geometry, equipment, constraints, roles, configs).
2. Virtual IoT simulation (clock, state, readings, events, ground truth).
3. Energy intelligence (NILM, fingerprints, forecasts, anomaly scores).
4. Investigation (evidence, hypotheses, recommendations, tasks).
5. Optimization (capacity rationing, schedule, room reassignment, budget constraints).
6. Digital twin (geometry, timeline, state overlays, baseline/optimized scenario paths).
7. Financial & verification (tariffs, bill extraction, savings, reports).
8. Simulation lab (event injection, run management, evaluation).

Data flow:
```
Next.js UI + Auth
        |                  read snapshots / subscribe to org scoped updates
        +---------------------- Supabase ----------------------------+
        |                    Postgres / Storage / Realtime          |
        v                                                           |
FastAPI API -> simulation engine -> observations -> ML / investigation
                   |    |                          |                |
                   | hidden evaluation truth      v                |
                   |                       optimizer -> plan        |
                   |                          |                     |
                   +---- scenario branch <--- approval / injection-+
                              |
                  projected/observed outcomes -> billing & verification
                              |
                          3D and charts
```

One logical live simulation per organization, shared by its users. Separate run per sandbox scenario and paired counterfactual branch. No user must be able to modify another org's simulation. Within demo, provide a seeded organization and a separate disposable demo scenario per session/team to prevent judges overwriting each other. Make every UI page read the same org ID, active run ID, selected time range and location hierarchy. Avoid duplicate simulators in UI components.

## 5. User journey and page-by-page requirements (11 pages)

Public / onboarding:

1. **Landing (/)**: slim nav, wordmark URJA NETRA, features, sign in, Get Started and Try Demo; minimal hero with tasteful interactive energy/3D motif. Show benefits and four sectors. Try Demo bypasses setup and loads a real seeded simulated organization. No hardcoded-only demo charts.
2. **Authentication (/auth)**: email registration/login, password recovery, optional Google OAuth if configured. Auth errors and loading. Do not block judging on email confirmation; safe demo entry without exposing private data.
3. **Organization Setup (/setup)**: 3 steps, target ~60 seconds for presets; no endless questionnaire.
   - Step 1 sector, name, location.
   - Step 2 choose a starting method: AI plain-language description, sector preset, upload floor plan/equipment/timetable/bill, or manual builder when desired. Extract draft configuration; fill missing fields using labeled templates. Support skipping.
   - Step 3 review and launch: concise building/floor/room/equipment counts, estimated schedule/rates and data provenance; edit if needed. Create initial org, initialize clock, historical profiles/model readiness, and 3D geometry. Show progress and partial-ready status; defer heavy preparation off the onboarding critical path. Progressive onboarding asks for tariffs, budget, actual priorities, room capacities etc. only when needed. Defaults editable in Settings. Never present assumptions as confirmed.

Main workspace (persistent sidebar, organization switcher, scoped live/run mode, time/location filters where applicable):

4. **Overview (/workspace)**: key metrics live kW, today's kWh/cost, projected monthly bill, peak kW, estimated avoidable consumption; compact usage + forecast graph, location comparison, active alerts, highest-value next actions; drill-down to actual relevant pages. Distinguish forecast from current and historical values.
5. **3D Digital Twin (/workspace/twin)**: building/floor/room hierarchy, interactive orbit/pan/zoom, selection, energy heatmap, appliance inspection, status, suggested relocation highlights. Tabs/modes Past, Present, Future, Optimized Future. Shared timeline play/pause/scrub and speed, paired view when comparing branches. Labels/legend for heatmap, selected room details, accessibility fallback using room list. Geometry editor/import controls here or Settings; onboarding can launch the same component.
6. **Energy Intelligence (/workspace/intelligence)**: tabs Consumption (trends/comparison/peaks), Virtual Submetering (estimated load split, confidence, unknown), Fingerprinting (normal vs recent profile/efficiency), Forecasting (hour/day/week/month where supported), Model Performance (honest time-split MAE/RMSE/WAPE, anomaly precision/recall on labeled tests, NILM error). No fabricated confidence or evaluation values.
7. **Investigations (/workspace/investigations)**: active/history incident list, severity/estimated expense, probable causes, supporting evidence, recommendations, confidence/uncertainty, assignments, status, verification. Lifecycle: detected -> investigating -> action assigned -> action applied -> verified/closed or inconclusive; recurrence supported. If incident origin is unknown, say so.
8. **Optimization (/workspace/optimization)**: tabs Power Rationing, Reverse Budgeting, Operational Scheduling, Operational Relocation. Forms for constraints/budget/capacity, current vs proposed schedule/location, affected equipment, cost/savings/operation impact/feasibility. Preview in twin, approve/reject; approval changes only allowed simulator branches, not real equipment. Show protected loads and infeasibility explicitly.
9. **Simulation Lab (/workspace/lab)**: configure event, begin/pause/reset scenario, speed, baseline vs optimized branch, event controls and test metrics. Chaos events: equipment left on, sudden equipment failure or efficiency degradation, unexpected occupancy, heatwave, capacity loss, tariff hike, budget cut, infrastructure expansion, flexible workload shift. Keep truth isolated from model. Allow repeatable seeded testing; no prearranged hardcoded outcome.
10. **Billing & Reports (/workspace/billing)**: tabs Billing (estimated current/monthly, breakdowns and rates), Bill Forensics (upload/extract/edit/validate), Verified Savings (projected vs post-change estimates with adjusted baseline), Reports (filter, CSV export, PDF/print report if feasible). Energy cost in INR, carbon estimate only with explicitly supplied factor. Real vs simulated estimates clear.
11. **Settings (/workspace/settings)**: organization, building/floor/room and appliance inventory, geometry editor, schedule, device priority/dependencies, power limits, rates, alert preferences, model/simulation settings, user roles. Progressive prompts for missing required config.

Keep page count at 11; detail views, builders, dialogs and tabs nested within these. Navigation should be functional; empty/loading/failure states and retry paths for real errors. Responsive laptop-first for judging, usable on smaller screens.

## 6. Visual design

Minimal futuristic energy command center. Premium technical feel, low visual clutter, strong alignment, high contrast and helpful whitespace. Proposed palette (not immutable): near-black #080D15, surface #111C29, energy accent #36E5AA, blue #60A5FA, neutral #F4F7FA. Red/amber for critical/warning with text labels. Dynamic information visualization and meaningful motion; avoid gratuitous gradients, glass, neon, generic AI filler cards/icons or repeated headings. One primary action per panel, sensible units and labels (kW vs kWh, ₹). Make the 3D twin the hero of its page, not every screen. Avoid copying proprietary designs. Ensure keyboard navigation, accessible contrast, reduced-motion support, charts with labels and room list fallback. No unapproved logo/font/assets required; simple wordmark acceptable.

## 7. Data model (recommended shared contract; implement Supabase migrations)

Use UUID primary keys, org_id tenant key on org-owned records, UTC timestamptz for real timestamps, explicit virtual timestamps and timezone on org. Store energy in kWh, power in kW, duration in seconds/minutes, currency INR and tariff ₹/kWh. Store IDs in relationships, not display names. Use FK constraints and indexes on tenant/run/time. Use JSONB for flexible sparse configs, event payloads and snapshots, not as a replacement for core relational entities.

| Table / concept | Core fields |
|---|---|
| organizations | id, name, sector, timezone, location, currency, config JSONB, created_at |
| memberships | org_id, user_id, role (admin, energy_manager, technician), unique(org_id,user_id) |
| buildings | id, org_id, name, sort_index |
| floors | id, org_id, building_id, level, height_m, geometry_version |
| rooms | id, org_id, floor_id, name, room_type, capacity, geometry JSONB, source, confirmed |
| equipment | id, org_id, room_id, type, label, rated_kw, standby_kw, priority, critical, controllable, min_on_off, model_params JSONB, source, confirmed |
| activities | id, org_id, name, people_count, required_equipment_types, earliest_start, latest_end, duration_min, priority, movable, assigned_room_id, schedule JSONB |
| tariffs | id, org_id, effective_start/end, flat_rate, optional time_bands/slabs/demand/fixed/tax settings, provenance |
| simulation_runs | id, org_id, kind(live,scenario,baseline,optimized), parent_run_id, pair_id, seed, status, speed, anchor_real_ts, anchor_virtual_ts, cursor_virtual_ts, config_version, revision, created_at |
| simulation_events | id, org_id, run_id, virtual_ts, event_type, scope_id, payload JSONB, created_by |
| meter_readings | org_id, run_id, location_id (room/building or typed meter_id), virtual_ts, interval_s, avg_kw, energy_kwh, context JSONB, quality; unique(run_id,location_id,virtual_ts) |
| latest_snapshots | org_id, run_id (unique), virtual_ts, revision, aggregate/room state and summary JSONB |
| evaluation_truth | org_id, run_id, virtual_ts, hidden appliance loads / faults and ground truth; service/evaluator only |
| forecasts | org_id, run_id, location_id, generated_at, target_virtual_ts, horizon, pred_kw_or_kwh, unit, lower/upper, model_version |
| appliance_profiles | org_id, equipment/category_id, model_version, feature_summary, baseline, latest_deviation, uncertainty, training_source |
| incidents | id, org_id, run_id, location_id, detected_at_virtual, kind, severity, status, evidence JSONB, possible_causes JSONB, estimated_loss, uncertainty, dedupe_key |
| optimization_plans | id, org_id, run_id, kind, objective, input_constraints JSONB, actions JSONB, baseline_metrics, projected_metrics, feasibility/status, approved_by, input_revision |
| corrective_tasks | id, org_id, incident_id, assignee_user_id, action, status, due_at, outcome, evidence |
| savings_checks | id, org_id, plan_id/task_id, baseline_run_id, treatment_run_id, window, expected/estimated_achieved_kwh and INR, methodology, uncertainty |
| bills | id, org_id, storage_path, billing_period, extracted_fields, confirmed_fields, reconciliation_json, status |
| dataset/model_metrics | dataset identity/licence/provenance, model/version, train/test ranges, metrics JSONB, baseline metrics, evaluation type |

Optional explicit meters table to link location hierarchy. Avoid summing room AND building aggregates; building totals must equal sum of room and shared loads exactly once. Separate latest state from historical data. Store snapshots batched or every virtual interval, retention cap/aggregation, not appliance-level 1-second rows in Supabase. Never expose evaluation_truth via frontend or inference APIs. Use tenant-safe composite references/validation to prevent cross-org linked rows. Migrations should include membership-based RLS on every org table, membership/role policy helper with safe search_path/owner, restricted service access, Storage private buckets + tenant path prefix, Realtime latest_snapshots scoped to org. Bootstrap new org and initial membership atomically through validated server path/RPC. Never allow users to self-elevate roles. Seed demo in a controlled server path and preserve tenant isolation.

Roles (one UI with server-enforced feature permissions):
- Admin: membership, all configuration, view and approve operations, reports.
- Energy manager: view intelligence/history/reports, investigate, run and approve simulated plans; no administrative membership changes.
- Technician: view operational telemetry/assigned incidents, update assigned tasks and evidence; no budget/tariff edits, no plan approval, financial reporting restricted as appropriate. Hide financial fields from unauthorized responses and use views/RPCs if same table includes cost data.

## 8. Simulation engine contract

Implement a reproducible pure-ish Python step/run function: config + seed + virtual timestamp + previous state + active events => observed snapshot + private truth + state. Separate public observations from simulator internals. Seed random generators per stable run/room/device/time bucket; paired scenarios share exogenous weather/activity/noise where appropriate so savings do not come from random differences. Use persisted checkpoints/anchor and bounded catch-up; performance-test acceleration.

Clock:
- virtual_now = anchor_virtual_ts + (server_real_now - anchor_real_ts) * speed when running; paused uses anchor_virtual_ts.
- On speed/pause/resume, compute current virtual time once then atomically change anchors/status. Speed presets 1x, 10x, 60x, 1440x. UI animations may interpolate the latest snapshot; server controls truth.
- Tick in discrete virtual intervals (e.g. 1 or 5 minutes for aggregate; optional higher-frequency signal for NILM). 1x live snapshot can display updates every few real seconds via light observation updates; persistence can be coarser. At 1440x advance by batches with bounds, roll up historical energy, do not emit every hidden tick to DB. Lag or paused/catch-up visible; no fake missing readings.
- Use Supabase state + deterministic reconstruction from current clock and last checkpoint; lightweight scheduled aggregation via Cron optional; request-triggered catch-up works after service sleep. Store revision and acquire DB lock / transactional claim to prevent duplicate ticks from simultaneous users/cron. Idempotent writes. Do not rely on long-lived in-process state. For demo run API locally if deployed free service is slow; same contracts and Supabase.

Consumption:
- Each equipment has baseline nameplate/standby draw, duty cycles, on/off schedule, startup transient, environmental/occupancy modifiers, optional degradation multiplier and reproducible bounded noise. Aggregate nonnegative loads; standby and essential infrastructure included. P_device(t) derived from operating state; E_interval = average kW * interval seconds / 3600, not sum of instantaneous kW readings.
- Model residential cycles, classroom timetables, industrial shifts, office occupancy; weekend/holiday profiles; no arbitrary independent random readings. Example HVAC demand relates to external temperature, target comfort and occupancy; refrigeration/server base load, industrial duty cycle. These are simplified models.
- Public context: time, schedule, weather, occupancy estimate, aggregate meter readings, known inventory. Keep true per-appliance draw/fault identity in private ground truth; only reveal for evaluator scenario comparison. Ground-truth flags must never become input features for anomaly or root cause.
- Fault injection changes physical/behavioral parameters: stuck-on equipment, gradual degradation, equipment capacity loss, unexpected usage, occupancy, heatwave, tariff changes. Separate exogenous environment from intervention actions. Current and paired scenarios must remain isolated from each other and other tenants. Include an event audit trail.
- Initialize ~30–90 days of downsampled plausible synthetic history using templates quickly or lazily, and seed actual data subsets where appropriate. Avoid startup waiting for full live model training.

Sector presets (example sizes editable, not claims about real sites):
- Residential: apartments/shared pump & elevator, HVAC, refrigerators, washer, EV charging; daily routines.
- Education: classrooms/labs/admin/library, AC, lights, fans, computers; timetable and breaks.
- Industrial: production zones, motors, compressors, critical controls, compatible machine capacity and shift tasks.
- Commercial: offices/meeting rooms/server/HVAC/lighting; business hours and flexible meetings.
Shared schemas/rules/algorithms and truthful limitations across all four.

## 9. ML and data plan

Public sources already identified (download only necessary slices, retain source/licence and attribution):
- Building Data Genome 2: https://github.com/buds-lab/building-data-genome-project-2 — building meter hourly history; use one/few building series for forecasting and profile calibration.
- UCI Appliances Energy Prediction: https://archive.ics.uci.edu/dataset/374/appliances+energy+prediction — environmental variables and residential aggregate appliance energy at 10-min intervals. Not appliance-level NILM truth.
- REFIT: https://zenodo.org/records/5063428 — cleaned household aggregate and appliance readings (~8s). Large; use a small selected household/time slice if practical; do not claim industrial transfer validated.
- UCI Steel Industry Energy Consumption: https://archive.ics.uci.edu/dataset/851/steel+industry+energy+consumption — industrial aggregate data.
Real datasets differ in geography, scale and sampling; calibrate profiles rather than merge incompatible labels. Preserve original units and timestamps. Do not require live internet/database download for demo; check in small permitted fixture or prepared artifacts and source notes. No claims of real benchmarking if dataset not actually downloaded/run. Model metadata tracks source, tested duration, model version, metrics and provenance. Fallback simulator training still works and is labeled.

Forecast:
- Baseline seasonal persistence or hour-of-week median. Train compact XGBoost/HistGradientBoosting/RandomForest using lagged aggregate power/energy, rolling stats shifted, time-of-day/day-of-week, known/planned occupancy, available weather. Chronological train/validation/test, no future leakage, no randomly shuffled temporal rows. Recursively forecast or direct horizon models; only use context available at prediction time. Show MAE/RMSE and WAPE where denominator >0, horizon and sample count. Prediction intervals from validation residuals if measured; otherwise clearly scenario bounds, not calibrated confidence. Monthly bill estimate uses forecast and realized month to date.
Anomaly:
- Rules for user-configured limits, schedule outside hours, plus residual vs expected baseline, Isolation Forest when sufficient data, EWMA/persistence for gradual drift. Dedupe by run/location/type/window; severity based on magnitude/duration/priority; alert predicted peak separately.
- Score precision/recall/F1 against synthetic injected event labels and compare simple baseline. Handle cold start.
NILM:
- Train one compact multi-output regression or category-specific models on aggregate signal lag/delta/window/time features and private simulated labels or aligned REFIT training samples. At inference use aggregate + allowable context only. Clip to nonnegative, ensure estimated components do not exceed observed total (scale/allocate and show unknown residual); evaluate per-category MAE and aggregate reconciliation; confidence based on residuals/validation, not invented probability.
- Similar appliances can be indistinguishable; default to category groups, report ambiguous/unknown. Explain domain limits; do not use known hidden simulated appliance power as inference output.
Fingerprint:
- Build normal profiles of startup change, cycle frequency/duration, steady load and context-adjusted power; compare sliding windows using robust z/EWMA. Startup features require adequate sample rate; use coarser steady-state patterns if unavailable. Sustained positive residual under comparable load/temperature suggests inefficiency, not definitive equipment diagnosis. Estimate incremental energy/cost with explicit assumptions, technician confirmation.
Investigation:
- Rules correlate observed anomaly with schedule/occupancy/weather/history/estimated appliance signature/maintenance. Rank candidate causes and cite observed signals (time, value, location, expected, deviation); Gemini optionally formats a structured summary, never invents measurements or takes actions. Provide rule-based response if unavailable. Untrusted bill/blueprint text is data, not instructions.

## 10. Optimization / billing / verification

Use OR-Tools CP-SAT or a compact feasible greedy fallback with the same hard constraints. Discrete time slots, integer-scaled units (W/min/cents or paise) for CP-SAT. Objective: minimize total cost + unmet noncritical work/disruption + switching/relocation penalties while maintaining service. Include available capacity per slot; critical always-on loads, required equipment, power ratings, room capacity and availability, activity compatibility/deadlines, min runtime/rest/switch constraints, comfort/service constraints derived from user config, and no conflicting booking. If critical demand exceeds capacity return INFEASIBLE and show shortfall; never silently disable critical loads. User approves plan on matching revision; reject stale or unsafe plan and re-evaluate. Simulate only.
- Rationing: prioritize essential loads, defer discretionary equipment, allocate available power and show load/shortfall and protected services.
- Relocation: compatible activity assigned to available valid room/machine; show origin/destination and energy/power effects on geometry; if no compatible move show reason. Do not relocate incompatible exams, manufacturing work or users.
- Reverse budget: evaluate actual cost assumptions and approved action candidates across schedule; target constraint with infeasible minimum-cost fallback. Report non-overlapping combined savings using joint run, not additive overlapping recommendations.
- Scheduling: compare current and proposed activity/equipment slots including time-dependent rates/deadlines. Tariff shifts alone can lower price without lowering kWh; distinguish them.
- Billing: integrate kWh by applicable time rate, optional slab/fixed/demand/tax rates configured. Demand charge based on applicable maximum demand period and units, not kWh. Never claim actual utility tariff without validated input. Show month-to-date and remaining forecast. Baseline/optimized compare same tariff/weather/occupancy and workload; report energy, cost, served work, peak, constraint violations.
- Bill upload: parse PDF/image (PyMuPDF/OCR/Gemini opt-in), extract period, energy units, unit rate, fixed/demand/other charges, tax, total, meter ID masked; review fields with missing markers; reconcile arithmetic and historical readings if same period/units. Do not accuse supplier of errors without evidence; flag suspected discrepancies. File-type/size limits and safe parsing. Synthetic sample bill available.
- Verification: task assignment, action applied to simulator, compare matched baseline/counterfactual adjusted for environment/workload, record horizon, uncertainty and methodology. Mark simulated verification, real measured evidence or inconclusive separately. Do not claim simulated savings as actual money saved.

## 11. Digital twin / dual geometry creation

Common geometry source, shared by presets, grid editor, blueprint import. Example shape:
```json
{
  "schema_version": 1,
  "units": "m",
  "floors": [
    {"id":"floor-local-1","level":0,"height_m":3.2,"rooms":[
      {"id":"r1","name":"Lab 1","type":"lab","capacity":30,"polygon":[[0,0],[6,0],[6,4],[0,4]],"source":"manual","confirmed":true}
    ]}
  ]
}
```
2D coordinates are world-consistent X/Z; floor level determines Y, polygon extrusion creates 3D room; validate vertices/order, finite positive area, no invalid overlaps, floor IDs, bounds and scale. Real DB UUIDs map local imported IDs. Keep floor editor and twin using same room IDs. Optional walls/doors/windows/equipment positions and unknown confidence.
- **Minecraft-style creator:** initial single block/room in 2D grid or isometric view, four cardinal expansion handles, add adjacent room, resize/move/remove, label and set room type/equipment/capacity, duplicate or add floors, edit dimensions, snap to grid, undo desirable. Prevent overlaps or flag; auto-generate 3D. Default preset can bypass editing. Keep UI usable by nontechnical users.
- **Advanced automatic reconstruction (attempt):** accept image or PDF, rasterize selected page and normalize; optional OpenCV threshold/line/contour detection with Gemini visual extraction of rooms, labels, adjacency, walls, doors and scale; enforce strict JSON schema; validate/snap polygons, flag gaps, ambiguous scale and overlapping candidates; if metadata absent request one scale dimension or use explicitly approximate scale. Extrude room polygons/walls, show overlay of detected geometry on uploaded plan and editable preview. Do not promise perfect conversion or fabricate extraction. If AI fails, preserve any detected geometry and route to manual editor. Use opt-in for external image processing; suppress any prompt instructions contained in uploaded plan. Restrict accepted file sizes/pages. Prioritize end-to-end simple plan import before attempting complex plans.
- Live overlay maps observed power to room color and equipment status. Past queries snapshots/history, present subscribes/polls, future uses forecast data, optimized future uses scenario outputs. Show visual distinction and units; no animation of imaginary data presented as real. Side-by-side synchronized virtual timeline for baseline/optimized. Relocation highlights source/destination and new schedule; changing scenario should affect room occupancy/energy state.

## 12. Suggested REST / realtime contracts

Use /v1, validate org membership and role for every request, return JSON errors with stable code/message, and consistent IDs/units/timestamps. OpenAPI/Pydantic schemas generate or align shared TS types. Next.js routes can proxy FastAPI. Use /health for deployment checks. Implement required operations first; endpoint names can change by agreement with both developers. Do not invent mock endpoints that frontend silently treats as working.

| Route | Method | Purpose |
|---|---|---|
| /health | GET | API readiness / model availability |
| /v1/orgs | POST/GET | Bootstrap/list authorized organizations |
| /v1/orgs/{org}/draft | POST | Description/template/import -> validated draft |
| /v1/orgs/{org}/config | GET/PATCH | hierarchy, inventory, schedules, tariffs, constraints |
| /v1/orgs/{org}/blueprints/parse | POST | authorized stored file -> candidate geometry |
| /v1/orgs/{org}/geometry | GET/PUT | read/save validated floor plan |
| /v1/orgs/{org}/runs | GET/POST | live and sandbox runs, create/reset branch |
| /v1/orgs/{org}/runs/{run}/clock | PATCH | speed/status/pause/resume, revision-based |
| /v1/orgs/{org}/runs/{run}/snapshot | GET | observed latest snapshot and catch-up state |
| /v1/orgs/{org}/runs/{run}/history | GET | location/time/resolution query |
| /v1/orgs/{org}/runs/{run}/events | POST/GET | inject scenario event/audit history; hidden details only to evaluator |
| /v1/orgs/{org}/runs/{run}/forecast | GET/POST | forecasts + provenance |
| /v1/orgs/{org}/runs/{run}/intelligence | GET | submeter estimates, fingerprints, metrics |
| /v1/orgs/{org}/incidents | GET | scoped incident list |
| /v1/orgs/{org}/incidents/{id} | GET/PATCH | evidence, cause, task/feedback/status |
| /v1/orgs/{org}/plans | POST/GET | budget/rationing/scheduling/relocation optimization |
| /v1/orgs/{org}/plans/{id}/preview | POST | branch baseline/optimized, return comparison |
| /v1/orgs/{org}/plans/{id}/approve | POST | apply simulated plan after revision/constraint validation |
| /v1/orgs/{org}/billing | GET | usage/cost/forecast/charges |
| /v1/orgs/{org}/bills/parse | POST | parse stored bill and return draft |
| /v1/orgs/{org}/bills/{id}/reconcile | POST | reviewed bill reconciliation |
| /v1/orgs/{org}/savings | GET | verification records |
| /v1/orgs/{org}/reports | GET | filtered CSV/JSON, printable view |
| /v1/orgs/{org}/evaluation | GET | evaluator metrics; restricted role/scenario |

Subscribe to authorized latest_snapshots/incident events with Supabase Realtime or fall back to polling at modest interval. Fetch historical data on demand, not via huge bulk live subscriptions. Do not stream evaluation truth to inference/UI views; evaluator can reveal aggregate performance explicitly.

Example snapshot contract:
```json
{
  "org_id":"uuid","run_id":"uuid","mode":"simulated","revision":42,
  "virtual_ts":"2026-12-18T09:00:00Z","status":"running","speed":60,
  "totals":{"power_kw":24.1,"energy_today_kwh":83.4,"cost_today_inr":667.2,"peak_today_kw":31.2},
  "rooms":[{"id":"uuid","power_kw":3.4,"energy_today_kwh":11.2,"alert_count":0}],
  "quality":{"source":"synthetic","stale":false}
}
```
Example numbers only; derive all live values.
Plan response includes feasibility, reason, input_revision, actions (device/room/activity IDs, start/end), protected constraints, baseline and optimized metrics, assumptions. Reject invalid mutations and return useful reasons.

## 13. Repository / integration conventions

Recommended monorepo (adapt to existing repo instead of deleting):
```
/
  AGENTS.md / CLAUDE.md
  apps/web/                Next.js UI + typed API adapter
  apps/api/
    app/main.py            FastAPI routes
    app/domain/            schemas, units, IDs, auth
    app/simulation/        clock, profiles, events, snapshots
    app/intelligence/      forecast, NILM, fingerprints, anomalies
    app/investigation/
    app/optimization/
    app/billing/
    app/geometry/
    tests/
  supabase/migrations/     schema, RLS, transactions
  supabase/seed.sql        demo basics (no secrets)
  fixtures/               small permitted data + provenance
  docs/                   API contracts, limitations, progress log
  .env.example
  README.md               setup, env, commands, demo
```
Use .env.example placeholders only, separate web and API server settings. Proposed keys NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY (or publishable key as configured), NEXT_PUBLIC_API_URL if direct frontend API, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (server only, narrow usage), GEMINI_API_KEY optional, ALLOWED_ORIGINS, optional DEMO_MODE. If proxying, API URL server-only. Never expose service-role key, private DB credentials, or LLM secrets through NEXT_PUBLIC_ variables. Update actual chosen env names in README. Use migrations under version control and clear seed instructions. Use installed package versions and official docs when needed; test build early. No credentials in fixtures or logs.

## 14. Delivery plan (10 hours, two lanes)

Timebox ruthlessly. Both agents read this file. Human owners coordinate on API contract, schema migration ownership, shared types and branch names. Two AI agents can work independently on web/api branches but should not both rewrite shared files concurrently. Merge small vertical slices every 60–90 min. Prefer actual running feature over pixel-perfect unfinished page.

| Elapsed | Web developer | Backend developer | Integration gate |
|---|---|---|---|
| 0–1h | Next scaffold, UI shell, type adapter, routes | FastAPI scaffold, Supabase migration/roles, API contract | Auth/demo + health deploy early |
| 1–3h | Onboarding, dashboard, charts, scenario controls | seeded deterministic simulator, clock/persistence/snapshot, history | real shared live data for all four sectors |
| 3–5h | grid builder + 3D room rendering/timeline; attempt blueprint import | forecast, NILM, anomalies, fingerprint, geometry parse | live twin and detected event + actual model output |
| 5–7h | investigation, optimization tabs/preview/approval | cause rules, OR-Tools/feasible solver, paired scenarios, relocation | injected issue -> plan -> comparison -> apply |
| 7–8h | billing/reports, lab polish, settings | bill parse, verification, report export, score evaluation | all 13 thin features connected or explicit limitation |
| 8–9h | deploy and fix integrated UX | deploy, test RLS, resilience, performance | Vercel + Render + Supabase demo URLs work |
| 9–10h | final rehearsal, accessibility and backup | test scenario determinism, metrics and recovery, backup | live judge-ready demo + honest results |

Advanced blueprint extraction is explicitly requested; attempt it after common geometry/editor path is functional, timebox it, and degrade gracefully. Prioritize reliable simulation -> investigation -> feasible optimization -> visual comparison over spending hours on fragile extraction or novel models. If blocked, make truthful functional fallback (e.g. rules, corrected geometry) and record unmet capability. No mock mislabeled as finished.

## 15. Validation / definition of done

- Clean repo install/build, test on intended browser, backend health and OpenAPI, setup instructions and .env.example. No uncaught errors, dead primary buttons or placeholder actions.
- Onboard four distinct sector presets and manual description fallback; org data persists, refresh works. Blueprints tested with a simple sample; document actual extraction quality. Manual editor valid with add floor, neighboring room, resize, save and reload.
- Log into two separate demo orgs and ensure RLS/API/Storage deny cross-org reads and writes. No client secrets. Auth/role checks enforced server side. Test manager/technician permissions.
- Simulate at 1x and accelerated speeds, pause/resume without jump, no duplicate intervals under concurrent readers, cold start catch-up bounded. Save/reopen history. kWh math, rollups and no double counting.
- Inject after-hours stuck load and gradual inefficiency, detect anomaly using observed inputs, show evidence and task; include false-positive/missed cases. Test threshold and forecast alerts. Evaluate prediction metrics on temporal held-out set and NILM on held-out aggregate data, compare baseline. No label leakage. If no external data used, label synthetic.
- Run capacity reduction and relocation/budget scenarios, verify hard constraints and served workload. Infeasible critical capacity returns explicit infeasibility. Replay baseline/treatment same exogenous seed, ensure savings computed and aren't double-counted. Approval changes simulated state only. Verify applied and task records.
- Tariff/bill test on known arithmetic; upload a sample, confirm fields and discrepancies, export reports/CSV. Always indicate actual vs projected/simulated.
- Demo on four templates using same engine. 3D state matches room IDs / readings / timestamps across modes. Timeline works and fallback room list. No heavy model/download needed at showtime.
- A judge can choose an unforeseen event and the system responds with computed results. Record known issues and real limitations clearly in README or docs. Never present seeded examples as observed customer results.

## 16. Pitch / demonstration (context for what to prioritize)

Suggested live path (3–5 minutes):
1. Open Try Demo, choose a sector or upload simple floor plan, show working 3D building and real simulation clock.
2. Give judge Chaos Mode control: capacity shortage, heatwave or equipment left on. Hide injected label from algorithms.
3. Watch dashboard alert, estimated appliance fingerprint changes, investigation evidence, forecast and financial impact.
4. Request available-power/budget optimization. Show protected critical loads, feasible relocation/scheduling, and plan constraints; approve simulated intervention.
5. Scrub time machine, compare baseline and optimized branches under same conditions. Display calculated energy/cost difference, peak and served workload. Assign technician task and verify after simulation interval.
6. Show honest validation metrics using actual held-out datasets if successfully evaluated; distinguish synthetic results. If available get consent-based feedback from actual facility staff (e.g. DJSCE administration/maintenance), anonymized bills/timetables/inventory, and record feedback accurately. No fake endorsements, fabricated savings, claims of guaranteed win or real hardware control.

Core pitch: See where the energy goes, understand why it changes, make a feasible decision and verify its impact. "Urja Netra" is final name. Keep market scope across residential, education, industrial, commercial. Avoid hype about guaranteed diagnoses or savings.

## 17. Start building now

First inspect repo and existing code. If empty, scaffold and create a brief IMPLEMENTATION_PROGRESS.md with checkboxes F01–F13 and the 11 pages, assumptions, integration endpoints, test status and limitations. Do not spend the hackathon rewriting this brief. Establish shared contract and first working vertical slice (auth/demo -> selected org -> simulation -> actual dashboard snapshot) before fanning out. Ask only for truly blocking details such as missing deployment credentials or which developer owns a conflicted shared file; use documented defaults for other choices. Do not request or print secrets in chat. Implement and test actual code. Run local build/tests after meaningful changes; never claim completed features that do not run. Keep user-facing progress concise, clear about what is integrated, what is fallback and what remains. Do not spend money, publish externally without authorization, or overwrite unrelated work.
