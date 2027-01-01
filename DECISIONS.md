# Technical decisions

The reasons below come from the project specification and the code.

| # | Decision | Why | Alternative | Trade-off |
| --- | --- | --- | --- | --- |
| 1 | Utility-based agents with hard rules | Choices can be calculated, explained and tested | Learned policy, or fixed rules only | Weights are hand-chosen |
| 2 | A* on a navigation graph | Optimal with an admissible heuristic, and quick on 84 nodes | Grid search, Dijkstra | Occupants follow graph edges, not free paths |
| 3 | One building model for drawing and navigation | What is drawn always matches where occupants can walk | Separate map and graph | The layout is fixed in code |
| 4 | Fixed 30 Hz step, separate from drawing | Same result at any speed or frame rate | Move by frame time | Needs interpolation to look smooth |
| 5 | Deterministic scenarios | Demos and tests repeat exactly | Random events | The app shows one version of each scenario |
| 6 | Optional seeded variation | Tests uncertain travel times without losing repeatability | Unseeded randomness | Ranges are illustrative |
| 7 | Hazards per zone | Simple to explain and compute | Continuous fire or smoke physics | Hazard is uniform within a room |
| 8 | Switch only for a 0.05 lead | Prevents dithering between similar routes | Always take the top score | May keep a slightly worse route |
| 9 | Exposure is half average, half worst segment | A short dangerous stretch is not averaged away | Average only | The 50/50 split is a judgement |
| 10 | React and Canvas, no backend | Panels suit React, and Canvas draws many moving items well | SVG, a game engine | Canvas content needs separate accessible text |
| 11 | Two baselines | `shortest` tests the utility function, `fixed` tests replanning | One baseline | More runs and a longer explanation |
| 12 | Weights left alone after the evaluation | Tuning until HAMR won would make the test meaningless | Tune on the same scenarios | HAMR shows no clear gain over replanning shortest path in the standard scenarios |
| 13 | Harder conditions are options, off by default | The original scenarios and results stay comparable | Change the scenarios themselves | More combinations than the tests can cover |
| 14 | A full staircase makes people wait, it does not block the route | A queue clears, a fire does not | Treat a full staircase as blocked | Occupants do not predict the wait, they only see congestion |
| 15 | Late reports delay blockages only, not hazard levels | Separates hearing that a route is closed from sensing smoke and heat | Delay everything | Favours HAMR, which uses hazard levels |
| 16 | Weight sets were listed before the sensitivity runs | Shows how much weights matter without choosing the best-looking set | Search for the best weights | A safety-heavy mix did better in the fire, and the app does not use it |

## Scope compared with the A03 brief

The brief suggests a campus map with capacity limits and uncertain travel times. HAMR differs:

- **Map:** a two-storey residential building, not a campus.
- **Capacity:** congestion scoring (8 other occupants gives a score of 0) and queueing. Staircases can have a hard limit, which is off by default.
- **Uncertain travel times:** varied by seed, in the evaluation and under Conditions in the app.
- **Tools:** TypeScript and our own A*, not NetworkX, SimPy or OR-Tools.
