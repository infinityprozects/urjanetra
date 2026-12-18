# Urja Netra (ऊर्जा नेत्र)

Team MergeInfinity · Srujan 2026 · PS04 · AI-powered energy management and optimization

## Working directory and decisions

Open the urjanetra Git repository as the workspace for both Claude Code and Codex. Run Git commands here and check that origin points to [infinityprozects/urjanetra](https://github.com/infinityprozects/urjanetra). Keep all new frontend, backend, database, model, test, research and documentation work here. The parent Srujan_2026 folder is a reference archive.

Use the team's latest explicit instructions first. The implementation brief in [AGENTS.md](AGENTS.md) and [CLAUDE.md](CLAUDE.md) defines acceptance criteria, the 11 pages, API contracts, constraints and validation. The research appendix records earlier exploration. Record later decisions here so both assistants share them.

## Product and scope

An administrator follows electricity use from a building down to individual rooms, investigates unusual demand, tests a change in a 3D simulation and evaluates its effect on service, power and cost. Virtual meters make the demonstration possible without hardware. All four sectors use the same engine with different equipment, schedules, priorities and tariffs. Support residential, educational, industrial and commercial presets. The first demo scenario uses a campus.

The two-person, ten-hour build targets all 13 features. Prioritize F01–F10 and F13, then deepen bill forensics and task accountability as time permits. Include consumption fingerprinting in F01, the 3D Energy Time Machine in F02 and operational relocation in F03. These are requirements, not a record of implementation.

| # | Feature | Functionality |
|---|---|---|
| 1 | Virtual Submetering (NILM) | Estimate appliance consumption from aggregate meter readings. |
| 2 | Counterfactual AI & Digital Twin | Simulate actual and optimized operations with quantified potential savings. |
| 3 | Intelligent Power Rationing | Allocate limited power by operational priority. |
| 4 | Reverse Budgeting & Scheduling | Generate feasible equipment schedules for a target electricity budget. |
| 5 | Autonomous Energy Investigation | Investigate anomalies, probable causes and gradual inefficiencies, with corrective recommendations. |
| 6 | Virtual IoT Smart Meters | Continuous realistic multi-location electricity simulation. |
| 7 | Centralized Live Dashboard | Monitoring, heatmaps, comparisons and historical analytics. |
| 8 | AI Consumption Forecasting | Predict electricity requirements and peak load. |
| 9 | Anomaly Detection & Smart Alerts | Detect unusual consumption and upcoming threshold violations. |
| 10 | Dynamic Billing & Recommendations | Configurable tariffs, monthly estimates and tailored conservation actions. |
| 11 | Electricity Bill Forensics | Upload bills, identify discrepancies and explain cost increases. |
| 12 | Verified Savings & Accountability | Assign actions and compare subsequent performance against estimated baselines. |
| 13 | Chaos Mode & Energy Stress Testing | Inject unexpected conditions to demonstrate real-time adaptation. |

## Engineering handoff

- Build the Next.js and TypeScript UI in `apps/web`, including the 3D view with React Three Fiber. Keep the FastAPI service and Python models in `apps/api`, Supabase migrations in `supabase/migrations`, small licensed samples in `fixtures` and project notes in `docs`.
- Start with demo access, organization selection, one simulation clock and a dashboard snapshot. Carry organization, run, location and virtual timestamp through each screen. Store power in kW and interval energy in kWh. Count each load once.
- Prototype NILM early. Use aggregate observations at inference and hold back appliance states and injected fault labels for evaluation. Report uncertainty, residual load and held-out error. Compare demand forecasting against a seasonal baseline.
- Under a supply cut, protect critical loads and deadlines. Try shifting flexible work or moving an activity to a compatible room. Explain infeasible budgets or capacity limits. Compare baseline and optimized runs under the same conditions, reporting simulated kWh, INR, peak kW and completed work.
- For a judge-controlled demo, inject an after-hours load or capacity drop, inspect the incident, preview a feasible plan in 3D, apply it to the simulation and check the outcome.
- Keep API credentials server-side, use free and offline fallbacks, and obtain consent before external processing of private bills or plans.

## Proposed energy assistant

A project-specific Model Context Protocol server is a design proposal. Research retrieval could return paper titles, pages and citations. Operational tools could query readings, forecasts, incidents, plans and scenario comparisons through the existing service with organization and role checks. Use the numerical engines for calculations. Keep simulation changes subject to the same approval and revision checks as the UI.

## Srujan research library

The original local archive contains 15 papers and four reports. The links below work independently of the parent directory. For offline reading on the original workstation, use the parent archive's Research paper and Case study folders.

### Research paper sources

- 01 - I-BLEND Indian Campus Energy Dataset · [Source](https://www.nature.com/articles/sdata201915)
- 02 - Building Data Genome Project 2 · [Source](https://arxiv.org/abs/2006.02273)
- 03 - ASHRAE Great Energy Predictor III · [Source](https://arxiv.org/abs/2007.06933)
- 04 - LEAD 1.0 Energy Anomaly Detection · [Source](https://arxiv.org/abs/2203.17256)
- 05 - HKUST Multi-Year Campus Smart Meter Database · [Source](https://www.nature.com/articles/s41597-024-04106-1)
- 06 - Chiang Mai University Dynamic Digital Twin · [Source](https://www.mdpi.com/2227-7080/13/10/439)
- 07 - Building Energy Forecasting Literature Review · [Source](https://www.sciencedirect.com/science/article/pii/S2210670718323862)
- 08 - Context-Aware Energy Anomaly Detection and Diagnosis · [Source](https://iris.polito.it/handle/11583/2970367)
- 09 - Probabilistic Day Ahead Electricity Demand Forecasting · [Source](https://www.nature.com/articles/s41467-026-69015-w)
- 10 - NILMTK Open Source Toolkit · [Source](https://arxiv.org/abs/1404.3878)
- 11 - Non Intrusive Load Monitoring Review and Outlook · [Source](https://arxiv.org/abs/1610.01191)
- 12 - NILM Benchmarking and Data Characteristics · [Source](https://www.areinhardt.de/publications/2020/Reinhardt_eEnergy_2020.pdf)
- 13 - BOPTEST Building Control Benchmark · [Source](https://doi.org/10.1080/19401493.2021.1986574)
- 14 - Model Predictive Control in BOPTEST · [Source](https://arxiv.org/abs/2301.13447)
- 15 - IIIT Hyderabad LoRaWAN Energy Monitoring · [Source](https://ieeexplore.ieee.org/abstract/document/9639822)
- 16 - Google Machine Learning for Data Center Optimization · [Source](https://research.google/pubs/machine-learning-applications-for-data-center-optimization/)

### Case study sources

- 01 - Berkeley Lab Proving the Business Case for Building Analytics · [Source](https://smartenergyanalytics.org/)
- 02 - Berkeley Lab EMIS Applications Showcase · [Source](https://smartenergyanalytics.org/)
- 03 - IES Performance Digital Twins Guide · [Source](https://www.iesve.com/support/white-papers/creating-digital-twins-guide.pdf)
- 04 - India RDSS Smart Meter Rollout Parliamentary Answer · [Source](https://sansad.in/getFile/annex/271/AU2542_Q8n9ja.pdf?source=pqars)
- 05 - Stanford University Building Analytics Success Story · [Source](https://betterbuildingssolutioncenter.energy.gov/sites/default/files/Building%20Analytics%20Success%20Story%20-%20Stanford_updated.pdf)

## Educational campuses

| Case study | Focus | Source |
|---|---|---|
| IIIT Hyderabad, India | IoT smart meters, LoRaWAN communication and oneM2M telemetry. | [Campus project](https://www.iiit.ac.in/lorawan/) · [Technical paper](https://ieeexplore.ieee.org/abstract/document/9639822) |
| IIIT Delhi, India | I-BLEND electricity and occupancy dataset. | [Research article](https://www.nature.com/articles/sdata201915) |
| IIT Gandhinagar and SSNNL, India | Student-built dashboard for monitoring energy and water infrastructure. | [Ministry of Education announcement](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2254507&lang=2&reg=48) |
| Parul University, India | Campus utility metering and billing. | [Qube case study](https://www.qube.eco/case-studies/parul-university-campus-utility-management) |
| IIT Madras Research Park, India | Energy management in an institutional complex. | [Elements Energy case study](https://elementsenergies.com/casestudy/iit-madras-research-park) |
| Chiang Mai University, Thailand | 3D campus, building, floor and room views. | [Peer-reviewed case study](https://www.mdpi.com/2227-7080/13/10/439) |
| Nanyang Technological University, Singapore | 3D campus energy audits, digital twins and simulated improvements. | [IES case study](https://www.iesve.com/products/case-studies/2835/NTU-EcoCampus) |
| National University of Singapore / Singapore-ETH Centre | 3D district energy resilience, occupancy and scenario visualization. | [Research project](https://martin-mosteiro.github.io/Digital-Twin-Enabled-System-Resilience/) |
| Hong Kong University of Science and Technology | Hierarchical campus metering, energy data and Brick Schema. | [Scientific Data article](https://www.nature.com/articles/s41597-024-04106-1) |
| University of Liverpool, UK | Calibrated digital twin and verification of intervention savings. | [IES case study](https://www.iesve.com/products/case-studies/43044/university-of-liverpool) · [Independent trade-journal coverage](https://www.cibsejournal.com/case-studies/double-act-developing-digital-twins-at-the-university-of-liverpool/) · [Video walkthrough](https://www.youtube.com/watch?v=AC0T2sFEpIA) |
| Heriot-Watt University, UK | Building-level models and campus performance monitoring. | [IES case study](https://www.iesve.com/services/projects/14343/heriot-watt-edinburgh) |
| Stanford University, USA | Building analytics and facility management. | [US DOE success story](https://betterbuildingssolutioncenter.energy.gov/sites/default/files/Building%20Analytics%20Success%20Story%20-%20Stanford_updated.pdf) · [Berkeley Lab showcase](https://bies.lbl.gov/sites/default/files/EMIS_Showcase_2020oct8_Final.pdf), p. 14 |

## Commercial and industrial facilities

| Case study | Focus | Source |
|---|---|---|
| Google DeepMind data centers | AI-based cooling optimization and the move toward automated control. | [2016 deployment](https://blog.google/company-news/outreach-and-initiatives/environment/deepmind-ai-reduces-energy-used-for/) · [2018 follow-up](https://deepmind.google/blog/safety-first-ai-for-autonomous-data-centre-cooling-and-industrial-control/) |
| 45 Broadway, New York | AI-based HVAC optimization and reported energy savings. | [BrainBox AI announcement](https://brainboxai.com/en/newsroom/brainbox-ai-announces-45-broadway-as-first-new-york-city-installation-of-its-autonomous-commercial-real-estate-climate-technology) · [TIME reporting](https://time.com/7201501/ai-buildings-energy-efficiency/) |
| GridPoint | Commercial energy management across multiple locations. | [Platform](https://www.gridpoint.com/) · [Customer cases and deployment](https://www.gridpoint.com/platform/deployment) |
| Cognizant 1Facility and AWS IoT TwinMaker | Building operations supported by a 3D digital twin. | [AWS technical case study](https://aws.amazon.com/blogs/iot/improving-building-operational-performance-with-cognizant-1facility-and-aws-iot-twinmaker/) |
| US DOE / Berkeley Lab Smart Energy Analytics Campaign | Energy analytics, fault diagnostics, savings and return on investment across many institutions. | [Campaign](https://smartenergyanalytics.org/) · [Final results](https://newscenter.lbl.gov/2020/10/20/berkeley-lab-building-efficiency-campaign-drives-95m-in-annual-energy-savings/) · [Toolkit](https://betterbuildingssolutioncenter.energy.gov/smart-energy-analytics-campaign-toolkit) |

## Residential and cross-sector optimization references

- [SPAN — priority-based power allocation during outages](https://support.span.io/hc/en-us/articles/25177059664791-Help-I-m-experiencing-a-power-related-issue)
- [EMHASS — electricity cost optimization and flexible load scheduling](https://emhass.readthedocs.io/en/latest/config.html)
- [Home Assistant — utility meters and configurable tariffs](https://www.home-assistant.io/integrations/utility_meter/)
- [India Ministry of Power — RDSS digitalization](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2297225&lang=1&reg=48)


# Original PS04 survey

18 December 2026 · Historical research and design options

## 1. Scope and terminology

The challenge is to demonstrate an electricity management platform using software-defined smart meters, with continuous telemetry, centralized monitoring across rooms or buildings, abnormal usage detection, threshold alerts, historical forecasting, configurable bill estimates and actionable energy-saving advice. A 3D campus or building representation is an additional opportunity for investigation.

Useful research terms include energy management and information systems (EMIS), energy information systems (EIS), building management systems (BMS), advanced metering infrastructure (AMI), fault detection and diagnostics (FDD), load forecasting, non-intrusive load monitoring (NILM), building information modelling (BIM) and building energy digital twins. Searching these terms independently reveals more established work than searching the exact hackathon title.

This is a curated public-source survey across academic publications, government data, vendor reports, repositories and community discussions. Implementation status refers to what was documented at the source's publication date. Vendor outcomes are reported claims, research demonstrations have their own experimental limits, and repository features are based on public documentation. The code and demos were inspected through their published descriptions and were not executed locally.

## 2. How widely has this idea been implemented?

There is no comprehensive public registry of implementations matching every PS04 requirement. The closest countable evidence comes from real building analytics installations, smart meter rollouts and energy forecasting challenges. These figures measure different things and must be interpreted independently.

| Initiative / evidence | Documented scale | Date and meaning | Source |
|---|---:|---|---|
| US Smart Energy Analytics Campaign | 104 participating organizations, over 6,500 buildings in the cohort | 2016–2020 research campaign. Of these, 85 organizations with more than 5,900 buildings had installed systems with reportable data. | [Berkeley Lab final report, section 3](https://eta-publications.lbl.gov/sites/default/files/kramer_provingbuildinganalytics_october2020.pdf#page=19) |
| GridPoint commercial energy management | More than 20,000 buildings | Vendor-reported installed footprint, 4 November 2026. | [GridPoint announcement](https://www.gridpoint.com/newsroom/co-founder-adrian-de-luca-returns-as-ceo-and-gridpoint-expands-its-energy-intelligence-platform-with-on-site-battery-storage) |
| India's Revamped Distribution Sector Scheme (RDSS) | 5.73 crore smart meters installed under RDSS, 7.24 crore across schemes | Ministry of Power parliamentary answer, 10 August 2026. RDSS count as of 30 June 2026. Includes utility-scale metering. | [Rajya Sabha answer 2542](https://sansad.in/getFile/annex/271/AU2542_Q8n9ja.pdf?source=pqars) |
| India's RDSS digitalization | 28 states, 45 distribution utilities with sanctioned works | Ministry of Power, 10 August 2026. Metering work covers approximately 19.79 crore consumers. | [PIB digitization report](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2297225&lang=1&reg=48) |
| United States AMI | 147,093,020 advanced meters | EIA 2025 data, released October 2026. | [Electric Power Annual table 10.05](https://www.eia.gov/electricity/Annual/table.php?t=epa_10_05.html) |
| ASHRAE Great Energy Predictor III | 3,614 teams from 94 countries, with 415 reproducible public notebooks | 2019 forecasting competition, documented in a 2020 paper. A measure of research and prototype activity. | [Competition overview](https://arxiv.org/abs/2007.06933) |

The Berkeley Lab study reports median annual energy savings of 3% for EIS and 9% for FDD, with a two-year simple payback. This is evidence that energy analytics can produce measurable results when coupled with diagnosis, maintenance and operational changes. It cannot establish expected savings for a simulated PS04 prototype. [Applications showcase](https://bies.lbl.gov/sites/default/files/EMIS_Showcase_2020oct8_Final.pdf#page=4)

## 3. Implemented systems and case studies

### Indian implementations and research

| Case | Implementation and evidence | What to study for PS04 |
|---|---|---|
| **IIIT Hyderabad smart campus** | Institutional announcement in 2020 describes installing 80 three-phase IoT meters, programmable reporting every 15 minutes, LoRaWAN transport and the oneM2M platform. [Institutional report](https://www.iiit.ac.in/lorawan/) · [Technical paper](https://cdn.iiit.ac.in/cdn/smartcitylivinglab.iiit.ac.in/api-media/pdf_files/Energy_Monitoring_Using_LoRaWAN-based_Smart_Meters_and_oneM2M_Platform.pdf) | Model the same campus meter architecture with virtual devices, meter identifiers and standard telemetry. |
| **IIIT Delhi, I-BLEND** | 2019 publication documents 52 months of electricity data at one-minute intervals, with occupancy and academic-calendar information. The campus contains seven buildings of different uses. [Scientific Data paper](https://www.nature.com/articles/sdata201915) | Indian classroom, laboratory, hostel, dining and facilities load profiles. Read the technical validation, data records, weather variables and calendar sections. |
| **IIT Gandhinagar and SSNNL** | April 2026 Ministry of Education announcement describes a student-developed web platform combining data across 53 hydro stations plus solar and pumping infrastructure. [PIB announcement](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2254507&lang=2&reg=48) | Centralized operational visibility, data validation, roles and dashboard layout at meaningful scale. Adjacent infrastructure use case. |
| **Parul University** | Vendor case study describes campus utility metering and billing. [Qube case study](https://www.qube.eco/case-studies/parul-university-campus-utility-management) | Department or tenant-level allocation, meter management and billing workflow. |
| **IIT Madras Research Park** | Commercial energy management case study, documented by Elements Energy. [Case study](https://elementsenergies.com/casestudy/iit-madras-research-park) | Energy management in a complex Indian institutional environment. |

### International deployments and pilots

| Case | Evidence and outcome | What to study for PS04 |
|---|---|---|
| **Berkeley Lab / US Department of Energy** | Large-scale evaluation of energy analytics and FDD. Individual organizations include Stanford University, Kaiser Permanente and Sprint. [Official results](https://newscenter.lbl.gov/2020/10/20/berkeley-lab-building-efficiency-campaign-drives-95m-in-annual-energy-savings/) | Facility management workflows, savings verification, economics and actionable fault detection. |
| **University of Liverpool, UK** | Powered by IES Live, a building performance model connected to operational data. IES reports a 14% predicted reduction and a 20.9% verified reduction, with £50,000 saved from February 2023 to May 2025 following an HVAC improvement. [Vendor case](https://www.iesve.com/products/case-studies/43044/university-of-liverpool) · [Video](https://www.youtube.com/watch?v=AC0T2sFEpIA) | Actual versus modeled consumption, measurement of savings following an intervention, digital twin user interface. |
| **Nanyang Technological University, Singapore** | IES reports modeling 21 buildings in detail after a campus-wide energy audit. Simulations identified an average 31% reduction potential in the second phase. [Vendor case](https://www.iesve.com/products/case-studies/2835/NTU-EcoCampus) | Compare buildings, visualize a whole campus and simulate conservation measures. Reported 31% figure is modeled potential. |
| **Chiang Mai University, Thailand** | Peer-reviewed 2025 prototype with campus, building, floor and room views, including electricity information across 25 engineering faculty buildings. [Research paper](https://www.mdpi.com/2227-7080/13/10/439) | Closest visual reference for a multilevel campus energy dashboard. Figures 10–16 show its interface. |
| **National University of Singapore / Singapore-ETH Centre** | 2021–2024 district-energy resilience demonstrator for a university campus of around 300 buildings. [Project website](https://martin-mosteiro.github.io/Digital-Twin-Enabled-System-Resilience/) | 3D electricity and cooling maps, occupancy-driven scenarios and comparisons between building types. |
| **Heriot-Watt University, UK** | IES pilot integrates metered and simulated performance data, organized as a campus model and building views. [Vendor case](https://www.iesve.com/services/projects/14343/heriot-watt-edinburgh) | Digital twins calibrated to historical bills, faults, data gaps and building-specific breakdowns. |
| **Hong Kong University of Science and Technology** | A published database documents 1,432 meters and over 20 campus buildings over roughly 2.5 years. [Scientific Data paper](https://www.nature.com/articles/s41597-024-04106-1) | Hierarchical metering, zone/equipment associations, data completeness, forecasting and benchmarks. |
| **Google DeepMind data centers** | In 2016 Google reported a 40% decrease in cooling energy under its AI approach. The work developed into autonomous control in 2018. [2016 Google announcement](https://blog.google/company-news/outreach-and-initiatives/environment/deepmind-ai-reduces-energy-used-for/) · [2018 follow-up](https://deepmind.google/blog/safety-first-ai-for-autonomous-data-centre-cooling-and-industrial-control/) | Predict the effects of potential recommendations from historical operating data. The reported figure concerns cooling energy in data centers. |
| **45 Broadway, New York** | BrainBox AI commercial HVAC optimization application. A reported outcome is a 15.8% reduction in HVAC energy consumption over 11 months. [Deployment announcement](https://brainboxai.com/en/newsroom/brainbox-ai-announces-45-broadway-as-first-new-york-city-installation-of-its-autonomous-commercial-real-estate-climate-technology) · [TIME reporting](https://time.com/7201501/ai-buildings-energy-efficiency/) | AI-assisted HVAC adjustment informed by weather and operating behavior. |
| **GridPoint** | Commercial multi-site energy platform with more than 20,000 buildings as of November 2026, according to the vendor. [Company platform](https://www.gridpoint.com/) | Portfolio dashboard, demand peaks, scheduling and building comparisons. |

### Commercial product references

These products can be reviewed as competitors or design references. Public product documentation establishes functionality at a high level.

| Product | Focus | Link |
|---|---|---|
| Siemens Building X Energy Manager | Portfolio energy monitoring and analysis | [Product](https://www.siemens.com/en-gb/products/building-x/applications/energy-manager/) |
| Schneider Electric EcoStruxure | Energy management for large buildings | [Product](https://www.se.com/uk/en/work/software/ecostruxure-building/large-buildings-energy-management/) |
| Autodesk Tandem | BIM-based building digital twin and facility information | [Product](https://www.autodesk.com/products/tandem/overview) |
| IES Live | Simulated baseline connected with measured operating data | [Liverpool implementation](https://www.iesve.com/products/case-studies/43044/university-of-liverpool) |
| BrainBox AI | AI-supported building HVAC optimization | [Deployment example](https://brainboxai.com/en/newsroom/brainbox-ai-announces-45-broadway-as-first-new-york-city-installation-of-its-autonomous-commercial-real-estate-climate-technology) |
| Qube | Smart metering and utility billing for Indian campuses and managed premises | [Education sector](https://www.qube.eco/for/educational-institutes) |

## 4. GitHub resources

### Complete or close prototypes

| Repository | Published functionality | Best reference for |
|---|---|---|
| [Smart Energy Monitoring System](https://github.com/millyc17-lgtm/smart-energy-monitoring-system) | Historical meter replay, forecast, anomalies, tariff scenarios, SQLite and Streamlit. [Published live demo](https://smart-energy-monitoring-system-exiz4cfleupwmm2r9eu7tq.streamlit.app/) | Very close functional comparison with PS04. |
| [DTwin](https://github.com/zencodelab/DTwin) | Commercial building simulation, Node telemetry and alerts, TimescaleDB/PostGIS and React Three Fiber interface, per repository description | Software-only 3D architecture and real-time visualization. |
| [GreenFlow](https://github.com/PhuocDang2104/green-flow-agentic-building-energy-control) | Example of BIM geometry, simulated building operations, semantic relations, predictive models and approval-based AI actions | Energy analytics linked to 3D building representation and decisions. |
| [Energy Anomaly Explorer](https://github.com/Taulark/Energy-Anomaly-Explorer) | Streamlit load profile dashboard, regression baseline and statistical deviation detection | Explainable lightweight anomaly detection. |
| [Building Energy Anomaly Detection](https://github.com/hadaperdida/Building-Energy-Anomaly-Detection) | ASHRAE-based anomaly models with artificial fault injection and evaluation | Reproducible test scenarios and precision/recall. |
| [ASHRAE energy EDA](https://github.com/omglu93/ashrae_energy_eda) | Exploratory analysis and outlier study of building electricity data | Data cleaning and quality problems. |

### Established platforms and simulation components

| Repository | Research role |
|---|---|
| [Emoncms](https://github.com/emoncms/emoncms) | OpenEnergyMonitor time-series storage, energy feeds, API and visualization. |
| [ThingsBoard](https://github.com/thingsboard/thingsboard/) | IoT telemetry ingestion, device registry, rule processing, alarms and dashboards. Simulated devices can send telemetry via supported APIs. |
| [LoadProfileGenerator](https://github.com/FZJ-IEK3-VSA/LoadProfileGenerator) | Agent-based synthetic electrical load curves for residential consumers. [Research paper](https://joss.theoj.org/papers/10.21105/joss.03574). |
| [EnergyPlus](https://github.com/NatLabRockies/EnergyPlus) | Detailed building energy simulation, including HVAC, lighting, weather and other operational inputs. [Official project](https://energyplus.net/). |
| [CityLearn](https://github.com/citylearn-project/CityLearn) | Multi-building energy environment for demand response, storage, control and reinforcement learning experiments. |
| [BOPTEST](https://github.com/ibpsa/project1-boptest) | Building simulation test environment for evaluating control strategies and performance. |
| [NILMTK](https://github.com/nilmtk/nilmtk) | Standardized dataset processing, meter hierarchy and appliance-level electricity disaggregation. Useful when only aggregate readings are available. |
| [Building Data Genome 2](https://github.com/buds-lab/building-data-genome-project-2) | Public meter data, preprocessing notebooks, metadata and modeling examples. |
| [LEAD1.0 dataset and code](https://github.com/samy101/lead-dataset) | Annotated real commercial electricity data for abnormal consumption detection. |
| [HKUST Meter Brick](https://github.com/LiMingchen159/HKUST_Meter_Brick) | Research code for representing and querying campus meters, spaces and equipment. |
| [That Open web-ifc](https://github.com/ThatOpen/engine_web-ifc) | Browser-capable IFC building model parsing. [Viewer demo](https://thatopen.github.io/engine_web-ifc/demo). |
| [AWS IoT TwinMaker samples](https://github.com/aws-samples/aws-iot-twinmaker-samples) | Building blocks for cloud-based 3D digital twins. |
| [AWS IoT energy monitoring sample](https://github.com/aws-samples/iot-x-energy-monitoring) | Reference implementation for energy monitoring on cloud infrastructure. |

Repository descriptions are evidence of publicly documented features. Installation, licensing, dependency compatibility and execution would need checking before incorporating any code into the team project.

## 5. 3D digital solutions and visual references

| Solution | What to explore | Link |
|---|---|---|
| Chiang Mai University smart campus | 3D faculty map with electricity bar charts and selectable buildings, then floor and room details. Review Figures 10–16. | [Paper and screen illustrations](https://www.mdpi.com/2227-7080/13/10/439) |
| NUS district-energy twin | Campus-wide cooling demand, energy intensity, occupancy, building types and scenario visualizations. | [Project site](https://martin-mosteiro.github.io/Digital-Twin-Enabled-System-Resilience/) |
| NTU EcoCampus | 3D masterplan, operational benchmarking and virtual testing of energy interventions. | [Case images and write-up](https://www.iesve.com/products/case-studies/2835/NTU-EcoCampus) |
| IES Live at Liverpool | Video walkthrough of energy trends connected to a calibrated virtual building. | [YouTube](https://www.youtube.com/watch?v=AC0T2sFEpIA) |
| Autodesk Tandem | Building information models and live sensor data visualization. | [Autodesk product](https://www.autodesk.com/products/tandem/overview) · [Getting started video](https://www.youtube.com/watch?v=I8sNN74MzJM) |
| AWS IoT TwinMaker with Cognizant 1Facility | 3D virtual building combined with operating data. | [Technical implementation](https://aws.amazon.com/blogs/iot/improving-building-operational-performance-with-cognizant-1facility-and-aws-iot-twinmaker/) |
| DTwin | Open code for telemetry, energy simulation and a browser-based 3D building view. | [GitHub](https://github.com/zencodelab/DTwin) |

For PS04 a model could represent campus → building → floor → room → simulated meter. Each space could display current power, recent energy use, predicted demand and anomaly state. A user could select a room, inspect the incident, compare its baseline and explore a potential energy saving. The virtual model needs stable room and meter IDs to associate geometry with analytics. A model driven entirely by simulated meters is appropriately described as a simulated energy digital twin or digital twin demonstrator.

## 6. Academic literature and datasets

### Priority papers and documents

| Paper or report | Contribution | How it relates |
|---|---|---|
| Kramer et al. (2020), *Proving the Business Case for Building Analytics* | Real-world evidence for building energy information systems and fault detection. | Problem validation and benefits. [Full report](https://eta-publications.lbl.gov/sites/default/files/kramer_provingbuildinganalytics_october2020.pdf) |
| Rashid, Singh and Singh (2019), *I-BLEND* | Long-running high-frequency electrical data in an Indian academic institute. | Virtual meter calibration and campus behavior. [Paper](https://www.nature.com/articles/sdata201915) |
| Miller et al. (2020), *Building Data Genome Project 2* | Large open meter collection with metadata and weather information. | Historical forecasting, building comparison. [Paper](https://arxiv.org/abs/2006.02273) |
| Miller et al. (2020), *ASHRAE Great Energy Predictor III* | Reviews international competition workflows, many based on gradient-boosted trees such as LightGBM. | Model selection, feature engineering and preprocessing. [Paper](https://arxiv.org/abs/2007.06933) |
| Gulati and Arjunan (2022), *LEAD1.0* | Annotated electricity series from 1,413 commercial meters, with benchmarks of eight anomaly methods. | Quantitative abnormal-use detection. [Paper](https://arxiv.org/abs/2203.17256) · [ACM publication](https://doi.org/10.1145/3538637.3539761) |
| *A multi-year campus-level smart meter database* (2024) | Campus electricity readings associated with machine-readable Brick metadata. | Meter hierarchy and aggregation, research-ready real consumption. [Paper](https://www.nature.com/articles/s41597-024-04106-1) |
| Manokeaw et al. (2025), *A Dynamic Digital Twin Framework for Sustainable Facility Management in a Smart Campus* | Requirements gathering, BIM/GIS integration and multiple room/building dashboards. | 3D user interface and energy-management workflows. [Paper](https://www.mdpi.com/2227-7080/13/10/439) |
| *Modeling and forecasting building energy consumption: A review of data-driven techniques* | Literature review of data-driven building energy estimation. | Compare forecasting model families and their limitations. [Paper](https://www.sciencedirect.com/science/article/pii/S2210670718323862) |
| *Towards a self-tuned data analytics-based process for an automatic context-aware detection and diagnosis of anomalies in building energy consumption timeseries* (2022) | Context-aware detection and diagnosis. | Moving beyond static threshold rules. [Paper](https://www.sciencedirect.com/science/article/abs/pii/S037877882200473X) |
| *Probabilistic day-ahead forecasting of system-level renewable energy and electricity demand* (2026) | Weather-based probabilistic forecasting at the electricity system level. | Research background for forecast uncertainty. [Paper](https://www.nature.com/articles/s41467-026-69015-w) |

### Public data for experiments

| Dataset | Coverage | Why useful | Source |
|---|---|---|---|
| **I-BLEND** | Indian academic institute, 52 months, minute-resolution electricity and occupancy metadata | Best geographic and institutional match. | [Paper/data access](https://www.nature.com/articles/sdata201915) |
| **HKUST campus meters** | 1,432 meters across campus spaces and equipment, about 2.5 years | Closest hierarchical dataset. | [Paper and data links](https://www.nature.com/articles/s41597-024-04106-1) |
| **Building Data Genome 2** | 3,053 meters across 1,636 buildings, hourly readings in 2016–2017 across multiple utility types | Generalizable building energy prediction and portfolio analysis. Select electricity meters for PS04. | [Dataset/code](https://github.com/buds-lab/building-data-genome-project-2) |
| **ASHRAE GEPIII** | 20 million-plus training observations, 2,380 meters in 1,448 buildings from 16 sources | Established competitive benchmark with public model examples. | [Kaggle](https://www.kaggle.com/c/ashrae-energy-prediction) |
| **LEAD1.0** | 1,413 commercial electricity meter series with anomaly annotations | Evaluate detection objectively. | [Dataset/code](https://github.com/samy101/lead-dataset) |
| **ElectricityLoadDiagrams20112014** | 370 customer electricity load series at 15-minute intervals | Lightweight multimeter forecasting benchmark. | [UCI data archive](https://archive.ics.uci.edu/dataset/321/electricityloaddiagrams20112014) |
| **iAWE** | Indian ambient, water and electricity household monitoring data | Residential and appliance usage patterns. | [Dataset site](https://iawe.github.io/) |
| **REFIT** | Household and appliance electricity measurements from real homes | Device-level scenario design and abnormal-use studies. | [University of Strathclyde](https://pureportal.strath.ac.uk/en/datasets/refit-electrical-load-measurements/) |

The public data can drive a simulated meter stream using historical replay, or can support calibration of synthetic data. Electricity readings for real campuses can distinguish the usage behavior of laboratories, lecture halls, offices and hostels. Keep the origin and timestamps of data visible in a demonstration.

## 7. Google research, historical archives and patents

| Resource | Why to investigate |
|---|---|
| [Google Research — Machine Learning Applications for Data Center Optimization](https://research.google/pubs/machine-learning-applications-for-data-center-optimization/) | Historical neural-network approach to predicting and optimizing operating efficiency. |
| [Google's 2016 DeepMind energy announcement](https://blog.google/company-news/outreach-and-initiatives/environment/deepmind-ai-reduces-energy-used-for/) | Early production AI energy optimization example, with measured cooling performance. |
| [DeepMind's 2018 follow-up](https://deepmind.google/blog/safety-first-ai-for-autonomous-data-centre-cooling-and-industrial-control/) | From recommendations to automated control subject to operational constraints. |
| [Google Research — recent advances in deep long-horizon forecasting](https://research.google/blog/recent-advances-in-deep-long-horizon-forecasting/) | Historical trends, related time series and longer forecast horizons. |
| [Google Research — Improving Renewables and Demand forecasting with ML-driven weather models](https://research.google/pubs/improving-renewables-and-demand-forecasting-with-ml-driven-weather-models/) | 2024 exploratory research on demand prediction using weather and probabilistic models. |
| [Google Research — Tensorized Interior Radiative Heat Transfer for a Scalable and Calibrated Building Energy Simulator](https://research.google/pubs/tensorized-interior-radiative-heat-transfer-for-a-scalable-and-calibrated-building-energy-simulator/) | Research into building physics simulation. |
| [Google Patents US11080620B2](https://patents.google.com/patent/US11080620B2/en) | Hierarchical localization of abnormal electricity consumption in buildings. |
| [Google Patents US11169498](https://patents.google.com/patent/US11169498) | Real-time power performance tracking and peak/abnormal consumption alerts. |
| [Google Patents CN119648163A](https://patents.google.com/patent/CN119648163A/en) | Building meter-based monitoring and electricity consumption threshold methodology. |
| [Google Books — Energy Management Handbook](https://books.google.com/books?id=hVWvMwEACAAJ) | Historical reference on energy management practice. |
| [ASHRAE Handbook 2015, chapter 41](https://handbook.ashrae.org/Handbooks/A15/IP/a15_ch41/a15_ch41_ip.aspx) | Archived handbook chapter on building energy monitoring. |
| [US DOE Smart Energy Analytics Campaign toolkit](https://betterbuildingssolutioncenter.energy.gov/smart-energy-analytics-campaign-toolkit) | Archived public campaign guidance, case studies and implementation materials. |

Patents describe claimed inventions and possible implementations. Independent field studies are needed to establish their performance or adoption.

### Search links for continuing historical research

The following are discovery queries for additional references, beyond the directly documented publications above.

- [Google Scholar — campus building energy forecasting](https://scholar.google.com/scholar?q=campus+building+electricity+consumption+forecasting+smart+meters)
- [Google Scholar — digital twins, energy monitoring and fault detection](https://scholar.google.com/scholar?q=building+digital+twin+energy+monitoring+fault+detection)
- [Google Scholar — virtual smart meter simulation](https://scholar.google.com/scholar?q=virtual+smart+meter+simulation+energy+consumption)
- [Wayback Machine — Smart Energy Analytics Campaign captures](https://web.archive.org/web/*/https://smartenergyanalytics.org/)
- [Internet Archive — energy management in buildings](https://archive.org/search?query=energy+management+in+buildings)
- [Indian National Digital Library — I-BLEND](https://ndl.iitkgp.ac.in/re_document/springer_nature_portfolio/springer_nature_portfolio/sdata201915)

Google research publications, legacy handbook material, Google Books and patent records were available through indexed search. Direct Wayback captures were not retrieved and the relevant Google Scholar discovery searches are provided for further exploration.

## 8. Reddit, Twitter/X, forums and other community material

Community discussions help identify what users actually struggle to understand. These are qualitative examples of individual concerns, not representative statistics or independently validated performance results.

| Discussion | Observed issue | Possible survey question |
|---|---|---|
| [Reddit — energy monitoring room by room](https://www.reddit.com/r/homeassistant/comments/1sc6yno/energy_monitoring_room_by_room/) | Desire to track consumption of individual spaces. | Is your current monitoring system able to isolate high-consuming rooms? |
| [Reddit — whole-house versus smart-plug meters](https://www.reddit.com/r/homeassistant/comments/1hqe9ai) | Confusion about whether parent and child meter readings are counted twice. | Can users distinguish measured totals from component breakdowns? |
| [Reddit — energy cost calculation too high](https://www.reddit.com/r/homeassistant/comments/1fe8iwk) | Difficulty reconciling energy dashboard cost with rate and reading units. | Can users explain the estimated bill using a tariff and actual kWh? |
| [Reddit Mumbai — unexpectedly high electricity bill](https://www.reddit.com/r/mumbai/comments/1uim7hb/getting_a_very_high_electricity_bill/) | Users discuss large month-to-month billing changes, appliance-level monitoring and slab rates. | What explanations would make sudden budget changes understandable? |
| [Reddit Udaipur — bill increase after smart meter](https://www.reddit.com/r/udaipur/comments/1upyuyy/very_high_electricity_bill_after_smart_meter/) | Public questions about changes in readings and billing after meter replacement. | Can an administrator distinguish an unusual load from a reading or accounting change? |
| [OpenEnergyMonitor forum — comparing tariffs](https://community.openenergymonitor.org/t/using-emoncms-data-to-compare-time-of-use-tariff-vs-standard-tariffs/17237/1) | Interest in applying different time-dependent prices to measured usage. | Would a tariff scenario tool assist scheduling decisions? |
| [Home Assistant community — peak/off-peak configuration](https://community.home-assistant.io/t/stuck-setting-up-peak-off-peak-electricity-tariff/419894) | Difficulty configuring split tariff periods. | How can users verify that the right rate applied at the right hour? |
| [Home Assistant — multi-tariff meter setup](https://community.home-assistant.io/t/quick-tldr-on-how-to-create-multi-tariff-energy-meters/585379) | Practical configuration of multiple price categories. | Which billing settings should be configurable? |

### Twitter/X and video references

Direct X searches returned limited indexed content. A third-party profile index identified the OpenEnergyMonitor handle, but individual posts were not reliably retrieved for citation. These direct links are starting points for your own review.

- [OpenEnergyMonitor on X](https://x.com/Openenergymon)
- [X search — campus energy digital twins](https://x.com/search?q=%22digital%20twin%22%20%22energy%22%20campus&src=typed_query)
- [X search — energy monitoring and smart meters](https://x.com/search?q=%22energy%20monitoring%22%20%22smart%20meter%22&src=typed_query)
- [IIIT Hyderabad technical presentation](https://www.youtube.com/watch?v=ccn-eBTJdao)
- [Berkeley Lab final program results webinar](https://www.youtube.com/watch?v=Z_GlO_Wz71w)
- [OpenEnergyMonitor blog](https://blog.openenergymonitor.org/posts/30/)
- [Home Assistant energy documentation](https://www.home-assistant.io/docs/energy)
- [Home Assistant utility meter, including tariff configuration](https://www.home-assistant.io/integrations/utility_meter/)

## 9. PS04 requirements mapped to technical research

| Requirement | Established approach | Research evidence or implementation to refer to |
|---|---|---|
| Virtual meters | Replay measured series or generate synthetic occupancy/device-based loads with a persistent timestamp and meter identity | I-BLEND, LoadProfileGenerator, EnergyPlus, ThingsBoard |
| Central monitoring | Time-series data pipeline and location-based aggregation | Emoncms, ThingsBoard, IIIT Hyderabad |
| Location comparison | Compare kWh, peak kW, night load and energy per unit floor area or comparable utilization | Building Data Genome 2, HKUST, NTU Ecocampus |
| Fixed-limit alerts | User-defined limit evaluated against each reading, alert duration, incident history | ThingsBoard, AWS energy monitoring example |
| Abnormal use detection | Forecast residuals, seasonal statistical baselines, Isolation Forest and evaluation on annotated faults | LEAD1.0, Smart Energy Monitoring System, Energy Anomaly Explorer |
| Consumption prediction | Time-based split, compare seasonal-naive baseline with model using lag, weekday, weather and occupancy features | ASHRAE GEPIII, I-BLEND |
| Monthly bill estimation | Aggregate kWh by tariff period/slab. Include configurable fixed fees as applicable. | Home Assistant Utility Meter, Qube |
| High usage ranking | Arrange spaces by measured consumption, normalized intensity and abnormal baseline deviation | HKUST, Chiang Mai digital twin |
| Energy-saving suggestions | Link detected event to likely operational cause and a measurable potential action | Berkeley Lab case studies, Google DeepMind, Liverpool |
| Optional 3D | Selectable virtual spaces carrying meter IDs, alerts and historical context | Chiang Mai, NUS demonstrator, DTwin, web-ifc |

### Research gaps and questions for the team

Existing projects already demonstrate individual elements of this idea. The survey suggests several questions worth investigating in the context of a software-only educational deployment.

1. How realistic are virtual electricity profiles when compared with measured loads for Indian academic buildings, including semester breaks, climate variation and hostel behavior?
2. How accurately can the system differentiate a normal laboratory peak, a persistently high overnight load, a sudden spike and a bad meter reading?
3. Can the application explain an alert in terms of expected consumption, actual consumption, excess energy, time and the affected location?
4. How can a parent building and its child rooms be aggregated without counting the same electricity twice?
5. Can a user understand why a forecasted monthly bill changes when usage or tariff settings change?
6. Would a 3D view make locating high consumption and resolving incidents faster than a standard dashboard for campus administrators?
7. Can energy-saving advice be checked using a clearly identified scenario, estimated kWh savings and a baseline? In a purely simulated environment, the resulting savings are modeled.

These are candidate investigation questions derived from the survey. Global novelty would require a systematic literature and prior-art review.

### Possible interviews for validating the problem

The campus facilities and electrical maintenance teams, hostel administrators, laboratory supervisors, college accounts department and students are suitable stakeholder groups. Ask which consumption data they currently have, how failures are identified, which meter-level details they need, how bills and tariff changes are tracked, what normal operating schedules look like, and what evidence they would require to trust a recommendation.

## 10. First reading list

If the team has limited time, read these first in this order.

1. [I-BLEND Indian campus dataset](https://www.nature.com/articles/sdata201915) — read the methods, calendar and data records.
2. [IIIT Hyderabad metering](https://www.iiit.ac.in/lorawan/) — see how an actual Indian campus organizes meter readings.
3. [Berkeley Lab final report](https://eta-publications.lbl.gov/sites/default/files/kramer_provingbuildinganalytics_october2020.pdf) — establishes the real operational value of this problem.
4. [Chiang Mai smart campus twin](https://www.mdpi.com/2227-7080/13/10/439) — especially Figures 10 through 16 for visual inspiration.
5. [LEAD1.0](https://arxiv.org/abs/2203.17256) — abnormal energy detection paper and benchmark.
6. [ASHRAE GEPIII](https://arxiv.org/abs/2007.06933) — forecasting approaches and practical tradeoffs. [First-place workflow](https://www.kaggle.com/competitions/ashrae-energy-prediction/writeups/isamu-matt-1st-place-solution-team-isamu-matt).
7. [Smart Energy Monitoring System](https://github.com/millyc17-lgtm/smart-energy-monitoring-system) — close software prototype.
8. [DTwin](https://github.com/zencodelab/DTwin) and [NUS project](https://martin-mosteiro.github.io/Digital-Twin-Enabled-System-Resilience/) — 3D telemetry and scenario references.
9. [Home Assistant forum](https://community.home-assistant.io/t/quick-tldr-on-how-to-create-multi-tariff-energy-meters/585379) — actual user-facing tariff difficulties.
