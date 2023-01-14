# ADR 01 · Use portable ES modules

## Context

The same source should run in the studio, the CLI and the release environment.

## Decision

Keep production physics, schema and search in browser-compatible ES modules. Use Node standard libraries at the evidence and packaging boundaries.

## Consequence

The runnable archive needs a local HTTP server for module workers and Web Crypto. The bundle ships its server, and installing packages is unnecessary.

[Implementation](../../tools/serve.mjs)
