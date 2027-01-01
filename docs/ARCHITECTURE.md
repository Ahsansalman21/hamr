# Architecture

## Components

```mermaid
flowchart LR
  subgraph World
    B[building.ts<br/>rooms, walls, graph] --> R[routes.ts<br/>precomputed routes]
  end
  subgraph Simulation
    E[engine.ts<br/>30 Hz clock]
    H[hazards.ts]
    A[agents.ts<br/>10 occupants]
    U[utility.ts]
    N[navigation.ts<br/>A*]
    L[lighting.ts<br/>controller signs]
    V[variation.ts<br/>optional seed]
  end
  subgraph Interface
    UI[React panels]
    C[Canvas renderer]
  end
  X[evaluation and scripts]
  B --> N
  B --> H
  R --> A
  V --> E
  E --> H
  E --> A
  E --> L
  A --> U
  A --> N
  L --> N
  UI --> E
  E --> UI
  E --> C
  B --> C
  X --> E
```

The simulation has no dependency on React or Canvas, so tests, the evaluation and the command line run the same code as the browser.

## Occupant states

```mermaid
stateDiagram-v2
  [*] --> Idle
  Idle --> Observing: fire alert
  Idle --> Protective: earthquake alert
  Protective: Taking protective action
  Protective --> Observing: shaking ends
  Observing --> Evaluating: reaction time passes
  Evaluating --> Evacuating: feasible route found
  Evaluating --> Assistance: no feasible route
  Assistance: Assistance required
  Evacuating --> Rerouting: route blocked
  Rerouting --> Evacuating: new route found
  Rerouting --> Assistance: no feasible route
  Evacuating --> Assistance: no feasible route on review
  Assistance --> Evacuating: a route opens
  Evacuating --> Evacuating: waits at a full staircase
  Evacuating --> Evacuated: reaches safe zone
  Evacuated --> [*]
```

No route reopens in the two current scenarios, so nobody leaves *Assistance required*.

## One routing decision

```mermaid
sequenceDiagram
  participant E as Engine
  participant H as Hazards
  participant A as Occupant
  participant N as A* search
  participant U as Utility
  E->>H: update hazards for this step
  H-->>E: zone levels and blocked edges
  E->>A: update with hazards and route loads
  A->>A: check route, hazard rise and timer
  A->>N: planned path to each exit
  N-->>A: nodes, edges, distance
  A->>N: detour, if a planned path is blocked
  A->>U: score each feasible route
  U-->>A: safety, distance, congestion, utility
  A->>A: choose, log the reason, walk
```
