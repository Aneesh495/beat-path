# ADR 06 · Declare lexicographic route costs

## Context

Fast completion, input simplicity and token collection may favor different routes.

## Decision

Offer four named tuple orders. Keep the full dynamic state per exact frontier layer. Prune using an optimistic time bound, current event count and total available score.

## Consequence

Changing criterion can change the trace. Token-free search refuses a state after its first collected point. First attempts exclude restore actions.

[Implementation](../../src/solver.mjs)
