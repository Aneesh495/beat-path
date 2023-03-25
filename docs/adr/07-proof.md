# ADR 07 · Verify using a separately written interpreter

## Context

Replaying with the planner’s physics alone can repeat a defect in movement or trigger semantics.

## Decision

Use full object scans, pixel nudge for physical contacts and rational comparisons for hazards in the reference model. Propagate optimal terminal costs backward on small graphs. In the separate refinement planner, use counterexample prefixes to split exact predecessor groups, with a verified abstract cost bound before claiming optimality.

## Consequence

Bounded candidate validation establishes feasible routes. Independent optimality claims require the reference graph under a named budget.

[Implementation](../../tools/reference.mjs)
