# ADR 11 · Freeze and validate the workload denominator

## Context

An outcome bundle can remain well-formed after a failed row or altered trace is removed and rehashed.

## Decision

Verify canonical job identities, expected dispositions, rollup, source and semantic trace. Run a process-level negative control for each mutation.

## Consequence

An invalid manifest fails early. Semantic controls must also fail after recomputing ordinary hashes.

[Implementation](../../tools/verify.mjs)
