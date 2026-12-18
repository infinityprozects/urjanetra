# Urja Netra

Urja Netra serves calculated synthetic readings for four sectors from FastAPI to a Next.js dashboard. Simulation Lab includes an isolated campus demo and a persistent clock for each signed-in site. See [implementation progress](IMPLEMENTATION_PROGRESS.md) for the current scope and handoff.

## Production deployment

- **FastAPI on Render.** Use the repository's `render.yaml` Blueprint with the existing Supabase project. Supply `SUPABASE_URL`, `SUPABASE_SECRET_KEY` for the campus demo, and `SUPABASE_PUBLISHABLE_KEY` for signed-in site runs. Confirm the deployed `/health` endpoint responds and keep server credentials out of Vercel. Scanned bill OCR requires an OCR runtime on the API host. Text PDFs remain supported without it.
- **Next.js on Vercel.** Set the Vercel **Root Directory** to `apps/web` and use the default Next.js build and output settings there. Set the Vercel production branch to `main`. Add `API_URL` with the HTTPS Render service origin, plus `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`. Use Node.js 22 or later.
- **Supabase.** Apply the SQL migrations in order. Set the Auth site URL to the production Vercel origin and allow that origin's `/auth` URL for email confirmation and password reset. Leave the local redirect in the allowlist if you still use local sign-in.
- **Smoke check.** Open the deployed landing page, start Try Demo, load the campus meter, sign into a test account, and confirm its saved site and Billing load. A successful frontend build alone does not verify that the hosted API and Supabase are connected.

## Run locally

Start the API in one terminal from the repository root.

```sh
cd apps/api
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m uvicorn app.main:app --port 8000
```

Start the web app in a second terminal from the repository root.

```sh
cd apps/web
npm ci
npm run dev
```

The server-side web proxy defaults to `http://127.0.0.1:8000`. Set `API_URL` in `apps/web/.env.local` if the API is elsewhere. [Energy overview](http://localhost:3000/workspace) provides read-only sector presets without a database.

### Use a signed-in site run

Apply the [account sites](supabase/migrations/20261218000600_account_sites.sql) and [account site runs](supabase/migrations/20261218000700_account_site_runs.sql) migrations in order. Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in both the web and FastAPI environments. Sign in, save a site in Setup, and open Overview or Simulation Lab. The first visit creates the run. Both pages use the same run ID, virtual time, and saved site configuration. Pause or change speed in the Lab and reopen either page to see the saved clock state. Try Demo opens the separate campus scenario.

Apply the [signed-in site alerts migration](supabase/migrations/20261218000800_account_site_alerts.sql) and set `SUPABASE_SECRET_KEY` on FastAPI to enable signed-in events. In Lab, select a room and schedule an after-hours load. Use 1440× to reach the next unscheduled window, then open the alert under **Site meter alerts** in Overview after three completed five-minute readings. The investigation shows supporting readings, standby demand, likely causes and suggested checks.

Apply the [signed-in corrective replay migration](supabase/migrations/20261218000900_account_site_replays.sql) before deploying the replay feature. In a site investigation, open **Preview corrective action**, confirm the simulated load can be switched off, and select **Apply in simulation**. Optimization shows both runs over the same observed window with simulated kWh and cost savings. The replay saves the site's tariff at approval, including any reduced rate applied to individual intervals.

Apply the [casework permission migration](supabase/migrations/20261218001000_account_casework.sql) when deploying signed-in Investigations. In Lab, select a room with active equipment and choose **Simulate rising demand**. After six completed scheduled intervals, follow the incident from Overview, review its evidence, assign a technician, and save the matched replay. The site operator can record the technician’s reported findings, verify the simulated result, record an inconclusive outcome, or reopen the case. The queue includes active and closed cases and links earlier occurrences in the same room.

### Validate virtual submetering

Energy Intelligence opens the saved site or the isolated campus run. Select the whole site or a room to compare completed meter intervals, inspect estimated equipment demand and its residual, review operating fingerprints, and check forecast and model errors. The 7- and 30-day projections repeat learned operating patterns and include dated schedule approvals.

To reproduce the measured benchmark, download the [UCI Individual Household Electric Power Consumption archive](https://doi.org/10.24432/C58K54) (Georges Hebrail and Alice Berard, CC BY 4.0). From `apps/api`, run `python evaluate_household.py PATH_TO_ZIP`. The script evaluates the same aggregate estimator against three measured circuits. It uses complete five-minute bins and requires a preceding contiguous reading. Training uses 1–14 January 2007 and testing uses 15–21 January. The page reads the bundled metrics offline. These measurements characterize one household; configured-site evaluations use synthetic meter history.

### Enable Simulation Lab

1. Apply the migrations in order using the SQL editor or your normal migration workflow. Ensure the Data API is enabled for the `public` schema. [Demo runs](supabase/migrations/20261218000100_demo_runs.sql), [demo events](supabase/migrations/20261218000200_demo_run_events.sql), [demo corrections](supabase/migrations/20261218000300_demo_corrections.sql), [supply cuts](supabase/migrations/20261218000400_demo_supply_cuts.sql), [corrective tasks](supabase/migrations/20261218000500_demo_corrective_tasks.sql).
2. From the repository root, copy the example to a Git-ignored file in the API directory. Fill in `SUPABASE_URL` and `SUPABASE_SECRET_KEY` in `apps/api/.env`. A legacy `SUPABASE_SERVICE_ROLE_KEY` also works. For a hosted FastAPI service, set these variables in that service's environment settings. [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys).

   ```sh
   cd apps/api
   cp -n .env.example .env
   # After filling in .env, run these commands from apps/api.
   set -a
   source .env
   set +a
   .venv/bin/python -m uvicorn app.main:app --port 8000
   ```

3. Open the local app, select **Try Demo**, then select **Start demo run**. Pause the run, select **60×**, and reload. Confirm the run ID, paused state, speed, and simulated timestamp match. Resume and confirm time advances. A private browser window should offer a separate run.
4. Select **Schedule after-hours load** and run at **1440×**. The load starts at the next 30-minute unscheduled classroom window. The meter alert appears after three consecutive five-minute readings exceed the classroom's standby load by more than 1 kW.
5. Select **Investigate alert** to inspect those three readings and the recommended checks. Open **Preview corrective action** to compare observed and projected energy and peak demand in the same 15-minute window. The estimate assumes enough discretionary load can be safely switched off and uses the demo tariff. Opening the preview leaves the simulated run unchanged.
6. Confirm the simulated load can be safely switched off and select **Apply in simulation**. Optimization opens the saved comparison between the original readings and a matched replay with the injected classroom load removed. Both use the same time window. The original run is preserved.
7. In Optimization, select **View in 3D Digital Twin**. Scrub or play the shared timeline to see both classroom readings together. The classroom geometry is illustrative. The load labels and colors come from the saved comparison. A readings table is available without WebGL.
8. Open **Energy Intelligence** to see the next 24 full hours of predicted campus demand and its expected peak. The accuracy table compares the forecast with same-hour-last-week demand over seven held-out simulated days. Set an hourly demand limit below the expected peak to see predicted breach windows here and in Simulation Lab.
9. In **Energy Intelligence**, open **Virtual submetering** for the latest completed five-minute appliance-group estimates and the unexplained **Unknown** load. **Energy fingerprints** compares the latest hour with matched normal campus readings. To see a deviation, schedule an after-hours load in the Lab, run at **60×** until the alert appears, then pause before the event ends and reopen Energy Intelligence.
10. In **Simulation Lab**, schedule a **Campus supply cut**, then open **Review rationing plan**. Try **4 kW** for relocation, **3.8 kW** for relocation plus deferral, or **0.8 kW** for an essential-load shortfall. Select **Show proposed move in 3D** for the feasible relocation. The plan uses a configurable cap and a fixed campus exercise with three activities. It leaves the original meter run intact.
11. Open **Billing & Reports** to see month-to-date cost, the remaining meter forecast, planned activities, and the month-end total. Set the regular tariff and optional reduced-rate window, then save. The tariff is saved in this browser. Export the summary as CSV if needed.
12. Follow **Open Reverse Budgeting** from Billing to use the same timestamp and tariff. Enter a target just below the projected bill to try schedule changes, or enter a target below month-to-date cost to see infeasibility. The optimizer only changes the three planned activities on remaining weekdays. They are additional to the meter forecast.

The browser identifies its run through an HttpOnly cookie with a seven-day lifetime. Supabase stores the session token's hash, the run ID, clock state, and scheduled events. The API reconstructs simulated readings, recent alerts, and investigations on demand. Investigations are available for 24 simulated hours after detection. A fresh session can start a new campus run. Automatic old-run cleanup and reset are still pending.

13. In **Billing & Reports → Bill upload and reconciliation**, upload a PDF, PNG, or JPEG up to 5 MB. Review the extracted fields and confirm which checks apply. The synthetic sample deliberately reports ₹2,090 against ₹2,040 in itemized charges. Correct the reviewed total to ₹2,040 and rerun the checks. Documents and drafts are not saved. Image and scanned PDF extraction use local Tesseract when available, or Vision via Swift on macOS. Manual review is available when OCR misses fields.

14. Open a classroom **Investigation** and assign the corrective task to a named person. Mark it in progress, apply the simulated correction if needed, then return to the investigation and select **Link saved replay and complete**. **Billing & Reports → Verified savings & accountability** shows the completed task, matched replay, simulated energy and cost avoided, and the replay tariff. Assignment is scoped to the demo and sends no notification.

## Sign in and set up a site

1. Apply [the account sites migration](supabase/migrations/20261218000600_account_sites.sql) to the Supabase project. In `apps/web/.env.local` set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` using the example file. Keep the Supabase secret key in the API environment.
2. Enable email authentication in Supabase. Set the site URL and allow your app's `/auth` redirect, such as `http://127.0.0.1:3000/auth`. Registration and password reset use these settings. Restart Next.js after adding the environment variables.
3. Choose **Get Started**, sign in, and open **Site setup**. Enter the name and location, choose a sector, edit the inventory, and launch. Each account has one saved site. Sign in with the same account in a different browser and open Overview to reopen it. A previous browser-only setup can be imported as a draft from the setup screen.
4. Check isolation with two accounts. Save a site as the first user, then sign in as the second user and confirm Overview does not show the first site's readings. The database policies restrict site reads and writes to the authenticated owner.

**Try Demo** remains available without an account. The campus Lab and its associated tools continue to use their separate demo run. Custom site readings are available in Overview.

For an existing site, open **Settings** or select **Edit site settings** in Overview. Save edits directly to the account. Custom hours use five-minute IST boundaries, with overnight hours split at 24:00. The saved configuration is used when Overview opens.

For an account site, open **Billing & Reports** and save its regular rate or reduced-rate window. The tariff follows the account. **Open Reverse Budgeting** carries the billing cutoff and checks a target using the same site projection. Custom sites currently compare the saved schedule against a target. The campus demo remains available for activity rescheduling. Month-to-date readings are reconstructed with the site's current configuration and tariff.

## Checks

Run `.venv/bin/python -m unittest discover -s tests` from `apps/api`. Run `npm run build` from `apps/web`.
