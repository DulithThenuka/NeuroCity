# NeuroCity · Colombo simulation lab

A local research prototype built with React, Three.js, FastAPI and SUMO 1.24. The simulation lab uses a fictional district. The separate Colombo view renders downloaded OpenStreetMap geometry. Do not use either view for dispatch or operational planning.

## Phase 03 · Colombo Central

Start the app as described below, then visit http://127.0.0.1:8000/#colombo or click Colombo in the navigation bar. Choose Download Colombo. A fixed Overpass request retrieves roads, simple building footprints, water, coastline, parks and traffic signals for a central study area. The first download requires internet access and the 3D view requires WebGL 2. The server stores the last successful response in .neurocity/colombo-v1.json. The cache is excluded from Git. Use Refresh to replace it. Leave at least 90 seconds between requests.

If the public service is unavailable, use Get query, paste the file contents into https://overpass-turbo.eu/ and run it. Export raw OSM JSON with geometry, then select Import JSON. GeoJSON, XML and PBF are unsupported. Imports last for this visit. Save snapshot creates a portable JSON copy. Maximum file size is 32 MiB.

Drag to orbit, right-drag to pan and scroll to zoom. Search loaded names, OSM way IDs or latitude and longitude, such as 6.9300, 79.8505. Click a roof to inspect its height and source. When height is missing, levels are multiplied by 3.2 metres, with 9.6 metres as the fallback. Junctions use at least three distinct neighbouring road nodes. Signal markers represent tagged nodes. Complex building relations and inner water rings are omitted. The coastline is an outline. Coverage depends on OSM completeness.

Illustrative traffic animates points along major road ways. Colours depend on a deterministic way-ID rule and the load slider. The layer has no observational or predictive value. Traffic speed, routing, forecasts and research metrics in the simulation lab still use the separate synthetic SUMO grid.

Map data © OpenStreetMap contributors, available under the Open Database License. See https://www.openstreetmap.org/copyright and retain attribution and licensing information when redistributing map data.

Run python -m unittest api.test_colombo and node --test web/geography.test.js for the focused tests. The scene test uses a renderer stub. For a live smoke test, download a map, search a way, select a building, toggle traffic, save a snapshot, reload and verify that Local cache appears. Return to Simulation lab to run the original controller experiments.

## Windows quick start

Install Python 3.12 x64 with the Python launcher, Node.js 22.12+ and Git. From the repository root run `./Start.cmd` in PowerShell. It creates a virtual environment, installs packages including SUMO, builds the frontend and starts the API. Visit http://127.0.0.1:8000 and use Ctrl+C to stop. For later sessions with no dependency or frontend changes use the following in Command Prompt.

    .venv\Scripts\activate.bat
    python -m uvicorn api.main:app

## Linux setup

    python3.12 -m venv .venv
    source .venv/bin/activate
    python -m pip install -r requirements.txt
    npm --prefix web ci
    npm --prefix web run build
    python -m uvicorn api.main:app

For development run the API with --reload and run `npm --prefix web run dev` separately. API schema lives at /docs. Keep the service on loopback. There is no authentication. SQLite stores summaries locally in runs.sqlite3. For PostgreSQL set DATABASE_URL in the server environment to a connection URI for a dedicated database with table creation permission. Never commit credentials. The two stores are independent. Opening the dashboard runs and records the default scenario. History lists the latest 30 summaries and reruns selected settings.

## First experiment

Select Scenario to change the incident, demand and random seed. The offline HTML preview includes three precomputed runs at 100% demand with seed 42. Its history resets on reload. The full installation runs SUMO on demand. Select Research to compare policies and see the previous run after rerunning. Choose a controller below the map. Use the timeline to pause or scrub the first 300 seconds. Export JSON before rerunning to retain the full replay. Each vehicle row contains ID, x and y in metres, speed in m/s and sampled CO₂ in g/s.

Drag to orbit, right-drag to pan, scroll to zoom. The map uses Three.js camera projection and OrbitControls with layered canvas rendering. Lit buildings, schematic coastline and location names are decorative. Vehicles interpolate between two-second samples. The overlay draws roads above buildings for visibility. Blue indicates the flood link and pink indicates closure. Queue hotspots count vehicles below 0.1 m/s on their nearest road segment. They do not identify crash risk.

## Route study

Pause and choose Routes. Set endpoints or click a pin to set an origin. Compare four strategies or download the CSV to compare 151 paired snapshots. Each row represents a route estimate at that instant. Consecutive frames are correlated. Use multiple independent seeds for inference. Run node --test web/network.test.js for route checks.

The planner enumerates simple paths on the nine internal junctions. Shortest minimizes distance, with ties resolved in enumeration order. Fastest minimizes estimated time using two-way link mean speeds capped at the speed limit with a 2 m/s floor. Empty roads use the speed limit. Balanced minimizes time divided by fastest time plus the corridor CO₂ proxy divided by the larger of 1 g or the fastest route's proxy. The proxy multiplies the current sum of traffic CO₂ rates on each link by estimated traversal time and sums across links. It is neither personal exposure nor fuel saved. Emergency ranks paths using 65% estimated time and 35% normal free-flow time. It does not control lights. These routing strategies are deterministic baselines for a future learned policy. The API emergency field retains the original fixed-endpoint free-flow Dijkstra reference.

SUMO emission-output samples in mg/s are converted to g/s. Five-minute totals use two-second left rectangles. No ambient sensor data or atmospheric dispersion model is included.

Only the three horizontal and three vertical corridors carry traffic. The surrounding city is scenery. A flood caps A1–B1 at 3 m/s. A closure excludes the link in both directions by rerouting generated traffic. Neither models water depth or structural physics. Emergency paths ignore queues, signal delay and priority.

## Research protocol

- Each direction gets independent Bernoulli arrivals for 240 seconds, with per-second probabilities of 0.16 horizontal and 0.08 vertical at 100% load. Compare the same demand XML across all controllers. The simulation stops at 900 seconds. Mean waitingTime covers completed trips only, excluding departure delay. Check completion counts before interpreting differences.
- Fixed uses the generated static 42/42 second green plan. Actuated uses SUMO detectors. Learned uses a one-step contextual bandit with exhaustive exploration. It chooses 24, 33 or 42 seconds north–south and assigns the remainder of 84 seconds east–west. Yellow intervals stay unchanged. This is a single network-wide decision per episode.
- Run `python -m api.train` in the active environment to regenerate api/training.json. Nine incident/load contexts × three actions × seeds 90001 and 90002 give 54 episodes. Reward is negative mean wait minus 900 per unfinished trip. Use the nearest demand bucket and the action with highest average reward. The displayed peak forecast is the rounded average sampled peak for that action and context. Its accuracy has not been validated.
- Run `python -m unittest -v` and `python -m api.benchmark`. See research/pilot.csv for the held-out pilot using seeds 42–46. The unweighted means of per-run mean waits are 40.29 s fixed, 34.16 s learned and 10.84 s actuated. All 1,760 trips per policy completed. Five normal-flow seeds on one synthetic grid cannot establish real-world performance.
- Next study should include a tuned fixed baseline, unseen loads, paired confidence intervals and a sequential controller with minimum green and clearance constraints. Track departure delay, throughput and tail waits alongside the mean.

## GitHub

The archive includes local Git history on main and tags v0.1.0 and v0.2.0. Check `git status` and `git log --oneline`. To publish privately with GitHub CLI, sign in to the intended account first.

    gh auth login
    gh auth status
    gh repo create NeuroCity --private --source=. --remote=origin --push
    git push origin v0.2.0

For subsequent work use feature branches, pull requests and the included CI workflow. Suggested next branch is feature/colombo-road-import. Priorities are licensed Colombo street data, demand calibration, more realistic flooding and an assistant grounded in measured scenario outputs.

## Phase 03.2 · Cinematic Colombo

Open http://127.0.0.1:8000/#colombo after building the web app. The existing local map is reused. Day, Sunset and Night affect the entire geographic scene. The browser remembers your environment and graphics settings. Choose Medium for the initial view. Zoom in to see the facade grid and individual lamps.

| Preset | Pixel ratio cap | Target FPS ceiling | Vehicle pairs | Reflection buffer |
|---|---:|---:|---:|---|
| Low | 1 | 20 | 500 | Off |
| Medium | 1.35 | 30 | 1,350 | 45% per dimension |
| High | 2 | 60 | 2,400 | 85% per dimension |

Frame rates are targets, not measured guarantees. Reflections use a mirrored building pass over closed water surfaces. The coastline remains an outline. Windows, illumination and ripples are artistic approximations. Landmark labels use up to twelve named building footprints in the snapshot. Explore landmarks or search for a location to animate the camera. Dragging interrupts the flight. Reduced-motion preferences start with camera transitions disabled and motion paused.

The floating dashboard measures the demo layer. Mean speed is weighted by major road length. The coloured percentages use the same road lengths. Junction counts cover the whole map. Demo cars loop within individual road ways and ignore turn restrictions. They do not represent live observations or simulated SUMO trips. Use the separate Simulation lab for controller experiments.

To verify, switch environments, change quality and check the water, use the landmark list, change demo load, pause traffic, and return to the simulation lab. Run node --test web/cinematic.test.js web/geography.test.js web/network.test.js for automated checks.

## Phase 03.3 · Colombo command center

The left rail opens Traffic, Environment, Incidents and Layers. Click the active tool again to collapse the panel. Change the light direction in Layers to move the building shadows. Shadows project onto the ground plane and the facade highlights approximate reflected sky. The lighting controls are artistic.

Traffic shows the percentage of major road length in the heavy band. Move along the demand chart to change the illustrative map load. The chart compares loads, not past observations. Incidents shows the eight longest heavy road ways, supports acknowledgement and lets you flag selected points for local review. These alerts and flags are session-only and never send notifications to authorities.

Environment starts with clearly labeled example values. Load a single station CSV using the example header timestamp,pm25,temperature,humidity. Include an ISO timestamp with timezone, particulate concentration in µg/m³, temperature in Celsius and relative humidity in percent. The browser accepts up to 10,000 unique readings and 1.5 MB. Data stays in memory until you reload, replace the map or leave Colombo. No sensor feed is connected.

Select the clapperboard to visit up to eight named landmarks and high buildings. Each stop lasts 7.5 seconds. Use previous, pause, next, stop or drag the map to take control. The expand icon opens presentation mode with a CSS fallback when fullscreen is unavailable. Escape or the shrink icon exits. Use the Simulation lab for SUMO research.

## Phase 04 — Colombo traffic engine (0.4.0)

Run Start.cmd and open http://127.0.0.1:8000/#colombo. Load the Colombo
map, open **Traffic engine** (cone icon), select a scenario and run the pair.
The previous illustrative traffic layer is hidden during replay. Close the
panel to restore it. Use the scrubber, speed selector and policy tabs to
inspect both runs at the same second. The ambulance button centers the
camera on its current position while it is on the road. Vehicles are
magnified at district zoom. The rest of the command center retains its
illustrative metrics.

### Method and limits

- Raw Overpass roads from the open map are converted to projected metres
  and sent to the local API. Shared node IDs define junctions. SUMO
  netconvert builds a simplified left-hand network, with imported and
  inferred signals. Missing speed limits default to 50 km/h on major roads
  or 30 elsewhere. Two-way lane counts are split evenly, minimum one each.
  No turn-restriction relations, measured flows or real signal plans are
  included. Map source © OpenStreetMap contributors, ODbL,
  https://www.openstreetmap.org/copyright.
- A five-minute trial generates up to 32 fastest free-flow paths between
  seeded edge pairs, favouring signal approaches. Normal demand releases
  one car per second for 120 seconds. Rush hour releases four per second
  from second 30 through 89. An ambulance is scheduled at 15 s on the
  quickest sampled path. Priority enables SUMO's blue-light device.
  This is a synthetic trip, without hospital selection or dispatch guidance.
- A closure removes the selected way in both directions. A crash caps speed
  there at about 10 km/h for the entire run. Routing happens after network
  edits. Some ways may carry no sampled trips. Different incident settings
  may change the sampled trips, so only compare policies within each pair.
- Each pair shares a route file, vehicle schedule, seed and signal phase
  structure. Fixed uses static timings. Adaptive uses SUMO gap-based actuated
  control. Neither policy trains a reinforcement learning model.
- The queue proxy counts all vehicles below 0.1 m/s each second. Mean stop
  is total stopped vehicle-seconds divided by entered vehicles, including
  incomplete trips and excluding pre-entry delays. CO₂ aggregates SUMO
  mg/s over one-second steps into kg. Totals depend on throughput. Check
  entered and completed counts before interpreting results. No teleports
  for long queues. Use multiple seeds before drawing conclusions.
- Only for local experiments. The engine accepts at most 5,000 ways and
  80,000 node references, allows one experiment at a time per process,
  and limits each SUMO subprocess to 90 seconds.

### Repeat an export

Choose **Export experiment** to save input geometry, parameters, hashes and
summary results. With the project virtual environment active, run from the
repository root and choose a new output filename each time.

```powershell
python -m api.paired "$HOME\Downloads\colombo-42.json" "$HOME\Downloads\pairs.csv" --seeds 42 43 44
```

Omit --seeds to repeat just the exported seed. Keep Python and SUMO versions
consistent for reproducibility. The CSV contains two rows per seed. Use the
seed as the pairing key. The CLI checks the map hash and, for the original
seed, the generated trip hash. No external map request is required.

## Phase 05 — AI Traffic Intelligence & Research Lab (0.5.0)

Run Start.cmd with Python 3.12 and Node 22.12+ and open
http://127.0.0.1:8000/#research. Keep the local server running.
Select **Local map** for the server's Colombo cache, or **Import JSON**
for a Phase 04 experiment, a raw Overpass file or a study spec.json.
Imported trial settings carry over. Raw maps default to normal demand,
clear roads and ambulance priority. **Train & evaluate** runs two training
episodes per training seed and four evaluation episodes per test seed.
The default pilot trains on 42–44 and tests on 101–103 when start seed is 42.
Tests must be disjoint from training. Use a new seed range for a final test
after exploring the validation results.

### How the study works

- The original five-minute trial, topology and demand generator are reused.
  All four controllers receive the same SUMO seed and route file for each
  evaluation seed. Check the trip hashes in evaluation.csv. The service
  uses a separate TraCI connection for each episode. Short startup retries
  while SUMO opens its socket can appear in the console.
- Fixed uses the generated static plans. Actuated uses SUMO's detector
  logic. Q-learning and DQN share a policy across junctions within each
  algorithm. At entry to a green phase with traffic, a policy chooses
  10, 20 or 35 remaining seconds. SUMO retains phase order and clearance
  states. Empty approaches retain the default schedule. Lane groups with
  any green movement count as green. These simplified plans have no
  real-world safety validation.
- State uses stopped and total vehicle counts on green and other inbound
  lanes, divided by 12 and clipped at 1. Q-learning bins each feature
  into four levels (256 states), with learning rate 0.15. DQN uses NumPy,
  two ReLU layers (32 and 16 units), a 6,000-transition replay buffer,
  batches of 32 every four transitions, clipped gradients and a target
  network copied every 200 transitions. Training exploration is
  max(0.10, 0.75 × (1 − episode index / training seeds)), starting at
  index zero. Evaluation freezes weights and disables exploration.
- Local reward is minus the sum of incoming stopped vehicle-seconds and
  CO₂ weight times incoming CO₂ in units of 10 g, divided by 100.
  Discount is 0.9 per 20 seconds. Zero weight removes the CO₂ term.
  The objective is a local proxy. Whole-network outcomes can move in a
  different direction. Report all baselines, including unfavorable runs.
- The 30-second congestion forecast is a ridge regression on the training
  episodes only. Inputs include current queue, 10 s and 20 s lags and
  simulation time. Queue means network-wide vehicles below 0.1 m/s.
  Held-out MAE is compared with the last known count. Hover on charts to
  inspect samples. Select a policy and seed to inspect the spatial map.
  Map cells total stopped vehicle-seconds over 300 seconds in 125 m squares.
  Glow radii are illustrative. Hover or touch a cell for its numeric value.
- Primary endpoints are cumulative stopped seconds per entered vehicle and
  total simulated kg CO₂ over 300 seconds. Report arrivals and entry delay
  too. Combined delay per scheduled trip adds seconds waiting to enter.
  Trips still running at 300 s are censored. Distinguish these endpoints
  from journey duration and real-world ambient air quality.

### Statistical analysis

Each seed is one matched observation. Compare Q and DQN with each baseline
on both endpoints, using AI minus baseline. With at least three seeds the
lab reports 95% percentile bootstrap intervals (10,000 seed resamples) and
two-sided sign-flip tests on mean differences. The null requires exchangeable
signs, with independent paired differences across seeds. Enumerate all signs
through 14 seeds, then use 20,000 sampled assignments with a plus-one
correction. Holm adjusts the eight p-values. Intervals are unadjusted.
Small pilots are exploratory. The tests condition on the trained policies
and one network. Repeat training separately and validate on calibrated
demand before generalizing. Avoid selecting the best agent on final test data.

### Files and recovery

Results live under .neurocity/studies in the local project and are ignored
by Git. **Load model** selects a completed study's saved JSON weights and
original scenario for evaluation. It does not resume gradient updates.
**Dataset** exports model.json, scenario, complete results, training,
evaluation, forecast and paired CSVs. For offline transfer to another
installation, extract a trusted study dataset's spec.json, result.json and
model.json into a new folder under .neurocity/studies named with 32 lowercase
hex digits and refresh History. Model files contain numbers, not executables.
The archive contains map geometry. Preserve the OSM attribution if sharing.

Use one local API worker. Only one research study runs at a time. Stopping
takes effect between episodes. An interrupted study is marked stopped after
a restart. Historical records remain until removed from the local folder.
The application has no remote access controls. Keep it bound to localhost.

## Phase 05.1 · RL optimization

Open [Optimization](http://127.0.0.1:8000/#optimize) after Start.cmd, or follow the link in the Research Lab. Load the cached Colombo map or import spec.json from an exported study. Import takes the trial, including demand and start seed. Choose the training plan separately. Runs are local to this server. Use one Uvicorn worker.

| Plan | Training seeds per model | Validation seeds per candidate | Held-out traffic seeds | SUMO episodes |
|---|---:|---:|---:|---:|
| Pilot | 3 | 2 | 4 | 29 |
| Full study | 50 | 10 | 30 | 350 |

With start seed 42 the full plan trains on 42–91, tunes on 2000–2009 and tests on 6000–6029. The server rejects overlap within a study. Keep the test set untouched during tuning. Use fresh ranges if the same test set influenced later design decisions. These are traffic seeds for a single training sequence, not independent replications of neural network initialization. Repeat entire studies with new seeds to measure training variability.

Each 300-second episode uses synthetic demand on a converted road network. The original DQN trains on the same traffic seeds as each candidate. The new shared policy acts on occupied approaches at green phase changes. It may delegate to SUMO actuated control or request 5, 10 or 18 seconds of remaining green. SUMO retains phase order. The original DQN uses a fixed-time base. Comparisons measure whole controllers, so differences cannot be attributed to architecture alone.

The ten inputs cover halted and present vehicles on green and other lanes, two maximum consecutive stop durations, two group differences, green lane count and episode progress. Local reward adds 2 per observed exit from a controlled approach, subtracts stopped vehicle-seconds and subtracts CO₂ in mg times weight / 10000. Divide the result by 100. Approach exits are a proxy for movement, not completed trips. The exploration rate adapts to training scores. Double DQN selects actions online and evaluates with frozen target weights. A dueling network combines value and mean-centered advantages. Replay uses proportional TD error priorities, importance weights and a 4096-transition buffer.

The search compares two or three predefined combinations of learning rate, discount and replay exponent. Frozen candidates rank by lowest mean validation score. For N scheduled trips the score is (halted vehicle-seconds + entry backlog vehicle-seconds + 20 × weight × total CO₂ kg) / N + 60 × (1 − arrivals / N). The test compares only the winner, original DQN, fixed and actuated signals on identical trip files per seed. Stopped time divides by entered vehicles. Inspect throughput and backlog alongside emissions because unfinished journeys may reduce total emissions. The historical thresholds are descriptive targets for normal demand.

Paired differences are agent minus baseline. The dashboard uses 10,000 percentile bootstrap resamples, two-sided sign flips (exact through 14 pairs, otherwise 20,000 samples) and Holm adjustment across 12 tests. Small pilots are exploratory. Neither these simulations nor their parameters are validated for real signal operation.

Pause after an episode, then use History to resume. After an interruption the unfinished episode reruns. Keep the same code and SUMO version. Checkpoints in .neurocity/optimization include replay, targets, weights and random states. Export study includes results, CSV tables, trial, model weights and validation ranking. The local replay checkpoint stays on disk. Phase 05 histories remain separate.

Run python -m unittest -v, node --test web/*.test.js and npm --prefix web run build to check the project.

## Phase 05.2 · Hybrid signal intelligence

Open [Hybrid PPO](http://127.0.0.1:8000/#hybrid) with a single local server. Import the supplied colombo52.json to reuse study 1b376663's network or use Local map. Import reads the road trial and scenario. Set training and test seeds separately. All traffic and results are simulated.

| Plan | Training seeds | Held-out seeds | Episodes |
| --- | --- | --- | --- |
| Pilot | 11000–11001 and 11002–11003 | 17000–17002 | 31 |
| Full study | 21000–21099, 21100–21199 and 21200–21299 | 31000–31049 | 900 |

Train each independent initialization on its own disjoint traffic sequence. Each repetition uses the first seed of its range for the NumPy generator. Freeze weights after the last episode. Each test seed reuses one trips.xml and simulator seed for three baselines and three variants per repetition. The same deterministic baselines run once per traffic seed. Never tune on held-out results. If you change the protocol after seeing them, choose new ranges. The server rejects overlap within a study. It does not reserve seeds across studies.

### Decision rule

SUMO controls phase order. At most once per green, after at least three elapsed steps and within two seconds of the scheduled switch, check occupied approaches and remaining green headroom. Block extensions when a receiving lane has a stopped vehicle and occupancy reaches 80% of estimated storage (lane length divided by 7.5 m, rounded down with a minimum of one). This is a spillback proxy. The demand gate checks competing queues, traffic on the served lanes and directly connected downstream greens. The hybrid can leave actuated timing alone or request up to five extra seconds based on queue size and receiving greens. Reported added seconds are requests, not measured changes against a counterfactual.

Cyclic max pressure compares the current pressure with the maximum green-phase pressure and extends only a positive maximizing phase. Pressure sums upstream halted counts minus mean downstream halted counts with equal served turn shares. This constrained variant preserves phase order. Gate off removes the demand filter. Local only masks downstream features and coordination while retaining the spillback check. These are inference-time ablations of the same learned weights.

The CPU controller uses a Bernoulli linear actor with a pressure-informed initial bias and linear critic, clipped PPO updates (0.2), entropy bonus (0.01), five passes, minibatches up to 64 and generalized advantage estimation (lambda 0.95, discount 0.96 per 15 seconds). Per junction, each action accrues local halted vehicle-seconds plus weighted CO₂ in mg / 10000, a quarter of downstream halted seconds and a 0.25 extension penalty. Reward is negative cost / 25. Evaluation extends at probability ≥ 0.5. No test updates occur.

### Interpretation and recovery

Each episode lasts 300 seconds. Stopped time divides by entered vehicles. Interpret total CO₂ with arrivals and entry delay because incomplete journeys affect totals. Average repeats within traffic seed before pairing. Report Hybrid minus each comparator, 95% percentile bootstrap intervals (10000 draws), paired two-sided sign flips (exact through 14 seeds, otherwise 20000 samples) and Holm correction across 15 tests. Intervals condition on trained models. Use the Interventions tab to check variation across repetitions. Avoid comparing old DDQN numbers on different seeds as a paired test.

Use Pause after episode and Resume checkpoint in History. Completed episodes, RNG and weights persist under .neurocity/hybrid. An interrupted episode repeats on resume. Keep code and SUMO versions unchanged. Export study includes models, raw episodes, per-seed means and paired tests. The SVG buttons export editable figures. The normal-demand targets are exploratory. This software is for simulation research only.

## Phase 05.3 · PPO policy recovery

Start the local server once and open [PPO recovery](http://127.0.0.1:8000/#recovery). Import colombo52.json from the setup archive for the same road snapshot as the reference pilot. Local map uses the current cache. Import reads trial data only. Previous experiments remain under their own tabs. No additional Python packages are required.

| Plan | Training | Validation | Held-out traffic | SUMO runs |
|---|---|---|---|---:|
| Pilot | 41000–41001 | 43000–43001 | 45000–45003 | 22 |
| Full study | 51000–51299 in three independent blocks of 100 | 53000–53009 | 55000–55049 | 930 |

Each training seed runs twice, once under actuated control and once with sampled PPO actions. Each validation seed runs one baseline and four candidates per repetition. Each test seed runs one baseline and one frozen policy per repetition. Runs within each seed use the same trip file and simulator seed. Do not reuse the held-out ranges to tune future changes. The overlap check applies within one study. Keep one server worker. Pause after an episode or resume from History. A checkpoint contains the current random states, agents, snapshots, records and pending training reference trace. An unfinished episode repeats after interruption.

### Controller and learning

The actor and critic each have a 24-unit tanh hidden layer. Inputs cover halted counts, traffic volume, queue imbalance, elapsed and remaining green time, downstream stops, approaching emissions and spillback. The action mask always permits delegation. The controller may request one change per green near its end, adding up to five seconds with available downstream space or cutting up to three seconds for opposing queues. It preserves SUMO phase order and respects min/max green limits. SUMO may leave no legal shortening window. Requested seconds are not measured causal time savings.

For each junction and interval between decisions, training reward is (actuated cost − policy cost) / 20. Each second of approach cost is halted vehicles plus CO₂ weight × mg / 10000. The counterfactual is a separate same-demand actuated simulation. It estimates a whole-policy comparison and cannot isolate a single action's causal effect after trajectories diverge. PPO uses four passes, minibatches up to 64, ratio clipping at 0.2, GAE lambda 0.95 and discount 0.96 per 15 seconds. The entropy coefficient moves toward 85% of the available actions' maximum entropy and stays within 0.005–0.25.

### Model selection and inference

Compare midpoint and final weights at confidence thresholds 0.42 and 0.56 using validation seeds alone. If the most probable action misses the threshold, retain actuated timing. Each repetition minimizes mean paired change in entry-inclusive delay + weight × change in total CO₂ kg − 0.5 × change in arrivals. Ties favor fewer interventions. This is a weighted preference, not a hard guarantee of higher throughput or lower wait. Selection freezes before test demand generation.

For each test seed average the repetitions before computing neural minus actuated outcomes. Paired tests use 10,000 percentile bootstrap resamples and two-sided sign flips (exact through 14 pairs, else 20,000 draws). Holm adjustment covers three metrics. Inference is conditional on the trained policies. Stopped time uses entered vehicles. Read emissions alongside completed trips and backlog. The dashboard shows probability mass before thresholding, actual decisions and flags near-zero or above-90% intervention. These are diagnostics, not targets.

Export study includes the selected models, selection ranking, settings, episode records, seed means and paired tests. The included pilot 9d9a321f is exploratory. PPO extended 1,130 of 1,192 eligible windows, with no eligible shortening windows. Mean stopped time rose 4.35 s and arrivals fell 2.75 despite 0.58 kg lower CO₂. All adjusted p-values were 0.375. No superiority claim is justified. This simulator has no connection to real-world signal hardware.

## Phase 05.4 · Residual signal control

Start with Start.cmd and open http://127.0.0.1:8000/#residual. Import spec.json
from a previous study to reuse its road network, or load the cached map.
Confirm demand, priority and incident settings. Run Pilot first (22 episodes).
Full study runs 930 episodes with three independent training blocks (71000–71299),
ten validation seeds (73000–73009) and 50 paired traffic seeds (75000–75049).
Pilot seeds are 61000–61001, 63000–63001 and 65000–65003 respectively.
Keep test seeds reserved when tuning. The API checks disjoint ranges within each
study. Checkpoints, history and exports live under .neurocity/residual.

### Method and interpretation

This is a short-horizon contextual bandit over SUMO actuated signals. Each
training opportunity samples uniformly among keep and feasible changes. Separate
linear ridge models (penalty 8) predict the next 12 seconds of local savings
versus a matched actuated trace, using stopped vehicles plus weight × CO₂ mg / 10000
per second. Same-signal observations do not overlap. Other signals can interact,
so the local target is a proxy. Inference requires eight observations each of
keep and the candidate action. Change timing only if the predicted gain over keep
exceeds the chosen margin. There is no minimum intervention quota.

Changes request at most two seconds within phase limits. Extensions require demand,
at most two seconds left and no detected spillback. Shortening requires a stopped
red queue and at least one second left after the change. Some actuated programs
provide no shortening opportunity. Checks count sampled signal-seconds.
Legal counts refer to eligible decisions. Requested durations may differ from
actual green time. Use only for simulation.

Validation compares midpoint and final models at gain margins 0 and 0.5. It
minimizes mean change in entry-inclusive delay plus weight × change in kg CO₂
minus 0.5 × change in arrivals. Ties prefer fewer changes. A nonnegative best
score selects actuated fallback (threshold -1). This weighted objective does
not guarantee individual targets. Check arrivals and emissions separately.
Only held-out runs enter paired inference. Repetitions are averaged per seed.
Bootstrap intervals condition on the trained policies. No actions or identical
outcomes do not establish policy equivalence. Export includes signals.csv,
episode rows, per-seed means, paired tests and the selected models. The sites
arrays in result.json contain decisions, keep, extend, shorten, legal extensions
and legal shortenings in that order.

## Phase 05.4.1 — Signal timing audit

Open http://127.0.0.1:8000/#timing after starting the app. Select Local map
or import the spec.json from a prior study. Pilot runs two seeds from 81000.
The 10-seed preset starts at 82000. Each seed uses identical trips under
actuated control, extension-only and shortening-only probes. No training
occurs. History and resumable checkpoints use .neurocity/timing.
The UI and API display 0.5.4.1. The npm version is 0.5.4+timing.1.

The map counts signal-seconds, not distinct phases. With demand, at most
12 seconds left and a green indication, the first applicable shortening
block is counted. A stopped competing queue, one second of remaining green
after the cut, minimum duration and no projected approach are required.
Moving vehicles at 1 m/s or faster are projected to their lane end over
four seconds at constant speed. This is a demand proxy without turning intent.
Extension requests require green demand, an approaching or stopped vehicle,
no stopped downstream traffic at 80% estimated storage on a loaded movement,
and at most four seconds left. Both probes request up to two seconds once
per phase within the configured bounds. Checks stop after a request until
the next phase. No clearance interval is edited.

Export audit includes matched episodes, per-signal counts and request logs.
Actual duration uses the next observed phase transition. An unfinished
request at cutoff is censored. Scheduled duration is a mutable estimate,
not a counterfactual. Use matched whole runs for outcomes. An inactive
probe provides no evidence about the effects of that action. These are
simulation diagnostics only. Preserve independent research evaluation seeds.
