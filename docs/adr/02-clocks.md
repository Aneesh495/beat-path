# ADR 02 · Separate model, beat and audio time

## Context

Frame delivery and device audio latency vary. Timing proofs need precise sample identity.

## Decision

Use 60 integer model ticks per second and a declared action grid. Derive visual beat position from tick and BPM. Schedule score notes on AudioContext time.

## Consequence

Pausing clears the scheduled audio stem and restarting creates a new anchor. Calibration shifts sound only, preserving a route’s model tick identity.

[Implementation](../../web/music.mjs)
