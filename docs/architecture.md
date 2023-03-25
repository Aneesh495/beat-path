# Architecture

![Beat Path components](diagrams/01-system.svg)

The studio and tools share one canonical level parser and production transition function. The browser worker builds a bounded planner result. The main thread consumes the witness through the same transport as a manual run. The release verifier reads a frozen manifest and uses a separate interpreter with integer pixel movement and rational relative clipping.

| Component | Ownership |
| --- | --- |
| [Canonical input](../src/level.mjs) | Closed schema, referential validation, canonical bytes and x-bucket index |
| [Dynamics](../src/model.mjs) | Avatar state, sensors, terminal conditions and trace events |
| [Motion](../src/movement.mjs), [contacts](../src/contacts.mjs) | Mode update, piecewise swept contacts, moving hazard tests |
| [Solver](../src/solver.mjs), [refinement planner](../src/abstraction.mjs) | Exact frontier search, bounds, beam refinement, continuation and counterexample-guided abstraction |
| [Browser transport](../web/transport.mjs) | 60 Hz tick accumulation, keyboard/touch, replay and practice |
| [Original sound](../web/music.mjs) | Synthesized score and scheduling tied to AudioContext |
| [Reference interpreter](../tools/reference.mjs) | All-object scans, rational contacts, pixel stepping and reverse graph proof |
| [Evidence verifier](../tools/verify.mjs) | Input identity, denominator, proof/result/trace comparisons |

## Search and proof envelope

![Search frontier](diagrams/06-search.svg)

At a decision boundary the complete next mask is chosen. The edge holds it for the grid span or until terminal state. Fixed masks determine all intermediate model ticks. Each layer retains the lowest input-change cost for identical dynamic state. The state includes tick, last input, both avatars, velocities, one-shot flags, keys, score, checkpoint identity, and camera. The catalog is finite where proved. Normal completion has no restore edge. Restart count is fixed at zero.

| Objective | Ordered minimization tuple |
| --- | --- |
| Fewest input changes | input changes, finish tick, negative token points |
| Fastest clear | finish tick, input changes, negative token points |
| Highest token score | negative token points, input changes, finish tick |
| Token-free clear | input changes, finish tick, with score constrained to zero |

The event lower bound is the existing count. The time lower bound uses maximum allowed primary displacement, with space for the maximum size clamp at the left wall. The score lower bound assumes every token can still be collected. Bounds stay optimistic for timers, second avatars, phases, and side effects, because they ignore additional restrictions from those rules. Exact exhaustion proves a result for the bounded horizon and supported input alphabet. A budget stop retains a feasible witness when found or returns unresolved.

Beam search limits memory by ranking exact candidates and diversifying a coarser position and mode abstraction. Coarse states never stand in for exact dynamics. A failed narrow run triggers width and granularity refinement. Each candidate outcome is replayed through exact transitions before reporting. The reference search constructs the complete tick graph for small profiles, then propagates optimal cost backward from terminal states. Replay of larger witnesses certifies feasibility.

![Proof paths](diagrams/07-proof.svg)

The separate refinement planner retains all reachable exact decisions within its state and tick budgets. It initially groups live states by clock, previous mask, selected mode and body properties. Terminal groups preserve score and finish tick. Every concrete edge has a corresponding abstract edge with the same input-change cost. The minimum abstract cost therefore bounds the concrete optimum below.

The planner follows the minimum-cost abstract path from the precise spawn state. When a representative transition cannot be reproduced, it splits the source block into states that enable the requested successor and those that do not. Each split preserves every concrete transition and eliminates that particular edge for the observed prefix. A concrete clear attaining the abstract minimum is exact. An empty abstract reachability set proves infeasibility once graph construction completes. Resource exhaustion returns unresolved. This audit path materializes the concrete graph before refinement and has no claimed speed advantage over the default planner.

The verifier independently replays both prefixes of each counterexample and checks their one-decision successors. It recomputes the partition transcript and matches the optimality and infeasibility results against the separate backward reference graph. Limits cover the state graph, simulation steps, number of splits and cumulative quotient-edge scans.

Continuations start with the exact observed model state including elapsed tick, mode changes and input mask. Successful suffixes are cached by objective and state within the unchanged level. Combining the browser’s input prefix with a planned suffix is replayed from spawn and labeled a continuation. No prior checkpoint restore enters that proof.

## Diagrams and decisions

| Design | Editable diagram | Rendered | ADR |
| --- | --- | --- | --- |
| Components | [DOT](diagrams/01-system.dot) | [SVG](diagrams/01-system.svg) | [1](adr/01-runtime.md) |
| Clocks | [DOT](diagrams/02-clocks.dot) | [SVG](diagrams/02-clocks.svg) | [2](adr/02-clocks.md) |
| Canonical parse | [DOT](diagrams/03-parser.dot) | [SVG](diagrams/03-parser.svg) | [3](adr/03-input.md) |
| Swept body | [DOT](diagrams/04-contact.dot) | [SVG](diagrams/04-contact.svg) | [4](adr/04-contact.md) |
| Trigger transaction | [DOT](diagrams/05-triggers.dot) | [SVG](diagrams/05-triggers.svg) | [5](adr/05-triggers.md) |
| Exact search | [DOT](diagrams/06-search.dot) | [SVG](diagrams/06-search.svg) | [6](adr/06-objective.md) |
| Proof scopes | [DOT](diagrams/07-proof.dot) | [SVG](diagrams/07-proof.svg) | [7](adr/07-proof.md) |
| Studio transport | [DOT](diagrams/08-transport.dot) | [SVG](diagrams/08-transport.svg) | [8](adr/08-transport.md) |
| Editor persistence | [DOT](diagrams/09-editor.dot) | [SVG](diagrams/09-editor.svg) | [9](adr/09-editor.md) |
| Circuit recurrence | [DOT](diagrams/10-circuit.dot) | [SVG](diagrams/10-circuit.svg) | [10](adr/10-circuit.md) |
| Acceptance | [DOT](diagrams/11-evidence.dot) | [SVG](diagrams/11-evidence.svg) | [11](adr/11-evidence.md) |
| Release | [DOT](diagrams/12-release.dot) | [SVG](diagrams/12-release.svg) | [12](adr/12-release.md) |
