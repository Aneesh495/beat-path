# ADR 04 · Sweep axis-aligned bodies

## Context

A fast avatar can cross a thin object between consecutive tick samples.

## Decision

Clip solids horizontally and vertically. Approximate moving rectangles as linear within each half tick, with strict overlap. Treat blink movement as discontinuous.

## Consequence

The collision contract is discrete and ordered. It supports exact grazes, which makes explicit margins and perturbation tests useful.

[Implementation](../../src/contacts.mjs)
