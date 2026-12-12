# ADR 10 · Keep recurrence separate from paced soak

## Context

A repeated admissible state is a statement about the model, while wall time measures continuous execution.

## Decision

Compare state, decision phase and object clock phases. In the soak, execute one tick per deadline and compare each normalized state to the independent cycle.

## Consequence

A short pilot validates the command. Normal-clock completeness requires a terminal full-duration record, with earlier failures retained.

[Implementation](../../tools/soak.mjs)
