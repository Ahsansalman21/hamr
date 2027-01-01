# Sample inputs and outputs

Each output was produced by `npm run simulate -- samples/<name>.input.json`. It lists results, hazard events and every occupant's decision log.

| Sample | Result | What to look at |
| --- | --- | --- |
| `fire` | 10 evacuated | A06 is blocked at 15.6 s and switches staircase |
| `earthquake` | 9 evacuated, 1 needs assistance | A09 has every route rejected |
| `fire-no-replanning` | 7 evacuated, 3 need assistance | The `fixed` baseline strands anyone whose route is blocked |

Input fields: `scenario` (`fire`, `earthquake`), `strategy` (`utility`, `shortest`, `fixed`) `seed` (a whole number, or `null` for the scripted scenario), `fireOrigin` (`ground`, `upper`), `stairCapacity` (people per staircase, or `null`) and `reportDelay` (seconds). All but `scenario` can be left out. An invalid value stops the run with an error message.
