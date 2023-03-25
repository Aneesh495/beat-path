# Frozen experiment plan

Profile `catalog-2026.12`, schema `beat-path/acceptance/1`. Deterministic fixtures need no random seed. The signed-off workload is defined in `tools/protocol.mjs`. The denominator includes 40 regular authored tracks, 10 mixed tracks, 50 interchange tracks, 10 impossible inputs, 3 objective alternatives, one forced unresolved outcome, and one recurrence.

| Profile | Input and limits | Acceptance |
| --- | --- | --- |
| Fast | Unit cases and library parse | Mechanics, 432 held-out traces, canonical schema and small reverse graph agree |
| Catalog | 700,000 simulated ticks per solver attempt; 250,000 reference transitions per independent proof | All 100 intended solvable fixtures supply complete witness; negative proofs agree independently |
| Baseline | Authored Broken Meter mask and independent reverse graph | Both find legal completion; raw input changes, ticks and scores are recorded |
| Abstraction | 12 cases from the frozen catalog, capped at 24,000 states, 300,000 simulation ticks, 256 splits and 4,000,000 quotient-edge visits | Independently replay both sides of each split and verify exact costs and infeasibility; retain both declared unresolved results |
| Browser | Release bundle served on loopback under current Chrome | Packaged witness, player-run file round trip, prior-draft recovery, checkpoints, objectives, share, malformed import, save/reload, cancellation, keyboard and touch |
| Tamper | Valid bundle copied and selectively rehashed | The actual verifier exits 1 and names the reason for each mutation |
| Circuit | Repeated known start state, original 60-tick route | The recurrence is checked against independent traces. A paced soak requires 86,400 measured seconds and all intervals |
| External | Exact authorized source id, build, rights and translation evidence | No comparative or completion claim until an authorized workload exists |

The verifier re-evaluates objective and trace. A conservative collision clearance estimate is the lower bound from the axis-aligned swept envelopes of hazards in the searched x cells. A zero estimate means those envelopes touch or overlap. Timing slack is sampled by shifting up to 32 input edges individually by one grid unit. Neither measurement certifies resilience to an arbitrary perturbation.

Capture UTC start/end, hardware, architecture, Node version, source and case id, planner limits, steps, edges, frontier, elapsed demand, terminal states, and rejection exit codes. Failed cases stay in the denominator. Retain the JSON from the original run. Compare performance numbers only within recorded build, machine and profile.

The fast conformance suite freezes three geometry families and seeds 193, 767 and 4289. Each seed controls 144 legal finite traces containing combinations of modes, grids, dual state, geometry and conditional hazards. Both interpreters must agree on every state and trigger event. These cases are separate from the catalog certificates.

The refinement evidence preserves two distinct budget stops. Return Key reaches the cumulative quotient scan cap. The zero-split Phase Relay control reaches the refinement cap. The independent reference reaches exact optima for both. Neither result is counted as unsatisfiable.
