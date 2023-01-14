# ADR 03 · Use a bounded declarative interchange

## Context

Users can import provenance claims, malformed files and unfamiliar object types.

## Decision

Reject unknown fields and enum values. Check bounds and references before compiling. Use a fixed-size bit index for one-shot object state.

## Consequence

New trigger behavior requires a versioned parser and matching model changes. The browser labels file provenance as unreviewed.

[Implementation](../../src/level.mjs)
