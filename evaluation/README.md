# Evaluation method

Question: does HAMR's utility-based routing evacuate people better than shortest-path-only routing?

## Strategies

| Strategy | Behaviour |
| --- | --- |
| `utility` (HAMR) | Scores routes on safety, distance and congestion. Re-evaluates every 2 seconds, when blocked, and when hazard on the route rises |
| `shortest` | Takes the shortest open route. Replans only when that route is blocked, to the shortest open one |
| `fixed` | Commits to its shortest planned route and never replans. If the route is blocked, the occupant stops and needs assistance |

All three use the same building, occupants, hazards and movement code. All receive the controller's blocked-route broadcasts, without delay in this comparison.

## Runs

- One scripted run per scenario and strategy, as in the app.
- 30 seeded runs per scenario and strategy. A seed changes walking speed (x0.8 to 1.2), reaction time (x0.7 to 1.5) and hazard pace (x0.8 to 1.25). These ranges are illustrative, not measured from people.
- Seeds 1 to 30 are the same for every strategy, so differences are compared in pairs.

Run it with `npm run evaluate`, or `npm run evaluate -- --seeds 100` for more seeds. It rewrites `RESULTS.md` and `results.json`.

## What the results show

Numbers are from the 30 seeded runs in [RESULTS.md](RESULTS.md).

1. **Replanning is what saves people here.** Without it, 6.70 of 10 occupants escaped the fire and 4.00 of 10 escaped the earthquake. With HAMR it was 10.00 and 9.00.
2. **HAMR did not clearly beat a shortest-path router that can replan.** Both evacuated the same number. Differences in evacuation time, hazard exposure and queueing were small, and their 95% intervals include 0. In the scripted scenarios, the two give the same evacuation outcomes.
3. **HAMR recalculates more often:** 11.77 times per fire run against 3.30, without a measurable gain in outcome.
4. **Replanning succeeded for every occupant who was stopped by a blockage**, 89 of 89 in fire and 104 of 104 in the earthquake.

## Why utility and shortest path are so close

- The building is nearly symmetrical. Each occupant's two planned routes differ by about 1 metre, so choosing either costs little time.
- Safety is scored from current hazard levels, not predicted spread. In the fire, HAMR also sends A06 toward Staircase B, and reroutes only once it is blocked.
- Ten occupants create little congestion.
- The controller tells everyone about blockages instantly, which also helps the baseline.
- The current route is kept unless another leads by 0.05, so small safety gains do not cause a switch.

We did not change the weights or scenarios after seeing these results. A larger building and more occupants would be a stronger test of the utility function.

## Later studies

| Study | Command | Finding |
| --- | --- | --- |
| [Search methods](SEARCH.md) | `evaluate:search` | A* found the same distances as Dijkstra and breadth-first search, with about a third fewer nodes expanded |
| [Harder conditions](CONDITIONS.md) | `evaluate:conditions` | HAMR evacuated the same number of people as the replanning baseline, but finished 9.45 s sooner with late reports and 1.72 s sooner with the upstairs fire |
| [Utility weights](WEIGHTS.md) | `evaluate:weights` | Weights barely matter in the earthquake. In the fire, a safety-heavy mix was 2.43 s faster with lower exposure. Safety alone was fast but raised exposure |

With late reports, HAMR leaves a route as its hazard level rises, while the baseline walks on until it hears about or meets the blockage. HAMR can do this because hazard readings stay live when reports are late. We kept the specified weights, since choosing new ones from the same runs would not be a fair test.

## Reading the numbers carefully

- `fixed` was added after the first comparison, to separate the value of replanning from the value of utility scoring.
- `fixed` shows shorter times and lower exposure only because it counts fewer people. Evacuation times cover evacuees only, and exposure stops being counted once an occupant is stranded.
- A09 is trapped in the earthquake under every strategy, because debris blocks the only doorway. No routing method can fix that.
- Hazard exposure is a synthetic score (hazard level multiplied by seconds), not a health measure.
