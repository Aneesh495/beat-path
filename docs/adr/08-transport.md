# ADR 08 · Play route witnesses through the live transport

## Context

A solver animation could interpolate over failures or conceal illegal input changes.

## Decision

Drive both manual and replay runs from the same tick accumulator and model. Change only the source of each mask. Freeze the run when inspecting the timeline.

## Consequence

Frame scheduling may delay display without changing deterministic state. Capture the finished model tick in browser evidence.

[Implementation](../../web/transport.mjs)
