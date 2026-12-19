# Urja Netra test samples

All files and example inputs are synthetic. Start with a disposable demo or an account you control.

## Setup and Settings

In Organization Setup, choose the matching sector and use the sample site name below. Use Mumbai, Maharashtra for location. Keep the preset equipment, or try the sample edits in the next section. Add the named room before assigning its outline if the preset uses a different name.

| Blueprint | Sector and sample site name | Sample room to assign | Expected candidates |
| --- | --- | --- | --- |
| [Education campus PDF](blueprints/01-education-campus.pdf) | Education · Maple Technical College | Classroom | 4 |
| [Residential block PNG](blueprints/02-residential-block.png) | Residential · Cedar Heights | Apartment A | 4 |
| [Industrial plant JPEG](blueprints/03-industrial-plant.jpg) | Industrial · Forge Works | Production | 4 |
| [Commercial office PDF](blueprints/04-commercial-office.pdf) | Commercial · Harbor Office | Open Office | 4 |
| [Retail PDF](blueprints/05-commercial-retail.pdf) | Commercial · Market Square | Sales Floor on page 1, Staff Room on page 2 | 3 per page |

Open **Import blueprint** in Setup or in the signed-in site's Settings. Upload a file, select a candidate using the highlighted preview, enter **34 m** as the drawing width, select floor **1** (or **2** for retail page 2), and assign the outline to the matching room. Repeat for additional rooms, save the site, and check that the selected floor and room appear in the Digital Twin after refresh. Use the two-page PDF to exercise the page picker. To test manual tracing, choose **Draw manually** and click around one room. These drawings use closed wall outlines for contour detection.

## Billing uploads

| File | Expected result |
| --- | --- |
| [Balanced text PDF](bills/balanced.pdf) | Extract 240 kWh at ₹7.50/kWh, energy charge ₹1,800 and total ₹2,040. Arithmetic checks should reconcile. |
| [Balanced PNG](bills/balanced.png) and [Balanced JPEG](bills/balanced.jpg) | Same bill for testing image OCR. Review and fill values manually if OCR is unavailable or incomplete. |
| [Campus discrepancy PDF](bills/campus-discrepancy.pdf) | Reported total ₹2,090 versus itemized total ₹2,040. Edit the reviewed total to ₹2,040 and rerun reconciliation. |

Manual entry fallback for the balanced bill. Use 1–31 December 2026, previous reading 10,000, current reading 10,240, meter multiplier 1, 240 kWh, rate ₹7.50, energy ₹1,800, fixed ₹150, demand ₹0, other charges ₹25, tax ₹90, adjustment −₹25, total ₹2,040. Compare arithmetic independently of any simulated usage comparison, which depends on the active site and period.

## Values to enter in other workspace flows

| Screen | Sample input and expected behavior |
| --- | --- |
| Authentication | Use an email inbox you control to register and recover a password. Use a second controlled inbox for technician access and account isolation. |
| Setup and Settings | Add a Classroom with custom weekday hours 09:00–17:00. Add Lighting at 0.02 kW standby and 0.45 kW additional, Cooling at 0.05 kW standby and 2.20 kW additional. Save and reopen Overview to check room readings. |
| Simulation Lab | Start Try Demo, schedule an after-hours load, use 1440× until an alert appears, then pause. For signed-in tests, select Classroom as the room. Open the observed alert from Overview. |
| Investigations | Use technician name Asha Rao. For a signed-in technician use the account identifier from the second controlled account where requested. Sample simulated finding: “Classroom load stayed above the expected standby level across three completed readings. Reviewed the operating schedule and requested a shutdown check.” Apply the simulated correction, reopen the replay after refresh, and attach the replay if the task controls are available. |
| Energy Intelligence | Set a 1 kW demand limit to exercise the breach path, then 100 kW for a high-limit control on the campus demo. Compare the configured limit with the forecast peak and related alert. |
| Optimization and Lab supply cut | Use a 30-minute signed-in rationing window during scheduled activity. Try 0 kW for an essential-load shortfall, then use the site’s observed peak plus headroom as a feasible control. For relocation try two compatible rooms, 20 people and 30 seats at the destination, with up to 15 minutes of delay. Review the resulting proposal and open the Twin preview when a move is proposed. |
| Optimization reverse budgeting | Try ₹0 to exercise infeasibility when standby loads persist. Use a second target above the projected monthly bill to exercise the already-within-budget result. Compare the starting cost with Billing on the same site, tariff and cutoff. |
| Billing tariff | Try ₹8.00/kWh standard with ₹5.50/kWh reduced from 22:00 to 06:00. Save and check the estimate and Reverse Budgeting. Review simulated replay savings in Billing where evidence has been linked. |
| Digital Twin and Reports | These views consume site data, saved plans and replays. Select the classroom and matching replay timestamp, try the comparison modes and check the reports export on the same site. |
