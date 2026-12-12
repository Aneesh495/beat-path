# ADR 12 · Stage archives on the exact tag

## Context

A digest without a relationship to a verified source or hosted object cannot identify the shipped app.

## Decision

Run checks in the tag checkout. Package the runnable bundle and public evidence, then stage a draft with hashes and verify each hosted asset before publishing.

## Consequence

Open gates require a prerelease. Private briefs and continuation storage are excluded by explicit packaging inputs.

[Implementation](../../.github/workflows/release.yml)
