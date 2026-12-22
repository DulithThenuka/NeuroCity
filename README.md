# NeuroCity · Colombo simulation lab

A local traffic research prototype built with React, Three.js, FastAPI and SUMO 1.24. The coastal district is fictional. All demand, roads and buildings are synthetic. Do not use these results for real dispatch or city planning.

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

Choose Normal flow, demand 100% and seed 42. Click a controller row to switch the replay. Drag to orbit, scroll to zoom and right-drag to pan. Mint vehicles move and amber vehicles are stopped. The chart tracks stopped vehicles over the first five minutes, sampled every two seconds. The white route uses Dijkstra from A1 to C1 with free-flow edge costs. Toggle it with the route button. Compare with a closure using the same seed. Export JSON before rerunning to retain full frames.

Only the three horizontal and three vertical corridors carry traffic. The surrounding city is scenery. A flood caps A1–B1 at 3 m/s. A closure excludes the link in both directions by rerouting generated traffic. Neither models water depth or structural physics. Emergency paths ignore queues, signal delay and priority.

## Research protocol

- Each direction gets independent Bernoulli arrivals for 240 seconds, with per-second probabilities of 0.16 horizontal and 0.08 vertical at 100% load. Compare the same demand XML across all controllers. The simulation stops at 900 seconds. Mean waitingTime covers completed trips only, excluding departure delay. Check completion counts before interpreting differences.
- Fixed uses the generated static 42/42 second green plan. Actuated uses SUMO detectors. Learned uses a one-step contextual bandit with exhaustive exploration. It chooses 24, 33 or 42 seconds north–south and assigns the remainder of 84 seconds east–west. Yellow intervals stay unchanged. This is a single network-wide decision per episode.
- Run `python -m api.train` in the active environment to regenerate api/training.json. Nine incident/load contexts × three actions × seeds 90001 and 90002 give 54 episodes. Reward is negative mean wait minus 900 per unfinished trip. Use the nearest demand bucket and the action with highest average reward. The displayed peak forecast is the rounded average sampled peak for that action and context. Its accuracy has not been validated.
- Run `python -m unittest -v` and `python -m api.benchmark`. See research/pilot.csv for the held-out pilot using seeds 42–46. The unweighted means of per-run mean waits are 40.29 s fixed, 34.16 s learned and 10.84 s actuated. All 1,760 trips per policy completed. Five normal-flow seeds on one synthetic grid cannot establish real-world performance.
- Next study should include a tuned fixed baseline, unseen loads, paired confidence intervals and a sequential controller with minimum green and clearance constraints. Track departure delay, throughput and tail waits alongside the mean.

## GitHub

The archive includes local Git history on main and tag v0.1.0. Check `git status` and `git log --oneline`. To publish privately with GitHub CLI, sign in to the intended account first.

    gh auth login
    gh auth status
    gh repo create NeuroCity --private --source=. --remote=origin --push
    git push origin v0.1.0

For subsequent work use feature branches, pull requests and the included CI workflow. Suggested next branch is feature/colombo-road-import. Priorities are licensed Colombo street data, demand calibration, more realistic flooding and an assistant grounded in measured scenario outputs.
