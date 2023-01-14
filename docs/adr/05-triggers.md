# ADR 05 · Stage effects after contact

## Context

A dual avatar or key collected mid-tick can affect later motion if updating while iterating hazards.

## Decision

Determine both bodies’ sweeps from start state. Abort sensors on collision. Apply surviving sensors in source order for each avatar, then validate solid occupancy.

## Consequence

The writer must order overlapping sensors deliberately. Checkpoint and camera use the primary body, while tokens are shared.

[Implementation](../../src/model.mjs)
