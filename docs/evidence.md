# Evidence index and preview status

The release workflow rebuilds and tests the exact tagged commit before uploading. Read the archived `summary.json`, `runs.json`, `browser/browser.json` and verifier logs for the exact run.

| Requirement | Implementation/check | Evidence | Status for preview |
| --- | --- | --- | --- |
| Movement, portals, dual, physical and sensor contacts, checkpoint profiles | `test/model.test.mjs`, runtime browser | Unit tests, browser checkpoint scenario and per-tick traces | Passed for the shipped rules |
| Original authored and mixed tracks, impossible fixtures, custom interchange | `tools/protocol.mjs`, `tools/verify.mjs` | Frozen catalog jobs and explicit denominator | Passed for the original catalog |
| Authorized external compatibility | `docs/coverage.md` | No supplied third-party input or permission proved | Blocked for external sources |
| Small exact proofs and large independent replay | `tools/reference.mjs` | Backward proof checks and full trace comparisons | Passed for declared proof/replay envelopes |
| Counterexample-guided abstraction | `src/abstraction.mjs`, `tools/abstraction-audit.mjs` | Independent split transitions, backward costs, budget controls and a forged-transition rejection | Passed for the frozen abstraction audit |
| Resource timeout and counterfactual controls | `tools/negative.mjs` and budget fixture | Actual verifier exit codes, logs and rehashed input mutations | Passed |
| Timed scene, controls, import, prior-draft recovery, exact demo witness and portable player run | `tools/browser-check.mjs` | PNG captures and browser observation JSON | Passed on the recorded Chrome profiles |
| Circuit recurrence | `src/replay.mjs` | Independent cycle trace and invariant | Passed for Clockwork Loop |
| 24-hour normal-clock circuit | `tools/soak.mjs`, `tools/verify-soak.mjs` | A full paced run needs its own terminal evidence | Unverified in preview |
| Stable release | `.github/workflows/release.yml` | Prerelease with gate disclosure | Blocked by remaining gates |
| Source/history scale requirements | Git source inventory | Project size and history targets remain open | Failed for this source |
