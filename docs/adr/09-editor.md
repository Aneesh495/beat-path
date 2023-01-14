# ADR 09 · Store two checksum-bound draft generations

## Context

A draft can be overwritten with malformed text or fail a local integrity check.

## Decision

Canonicalize a validated draft, compute SHA-256, and store current and prior in one localStorage record. Verify on reopen and recover the last valid generation.

## Consequence

Saving is bounded by browser quota. People can export source JSON independently of local storage.

[Implementation](../../web/editor.mjs)
