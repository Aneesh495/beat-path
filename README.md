# Beat Path

An original rhythm-platform studio with a fixed-step hybrid solver, playable authored tracks, and a bounded JSON level lab. Replay a solver route in the same browser transport that plays manual inputs, or inspect a single tick in the timeline.

## Play

Download the runnable archive from [GitHub Releases](https://github.com/Aneesh495/beat-path/releases), extract it, and run `node tools/serve.mjs --static`. Open the address printed by the server. From source, use `make bootstrap` then `make play`.

Node.js 22 or newer and a current desktop or mobile browser are required. The server listens on loopback. No account, network service, or dependency installation is needed. Choose **Play track** or press **P**. Hold **Space**, **W**, or **Up** to act, use **Left / Right** or **A / D** in directed tracks, and press **R** to reset. The mobile action buttons implement the same mask. Turn sound on to hear the original synthesized score and adjust latency in **Settings**.

## Phase Relay

The opening track uses inverted gravity, dual motion, an active-window shutter, a practice checkpoint, and two optional tokens. Solve it, inspect the split in the route log, then select **Replay route** to run the same legal inputs at the gameplay rate. The default objective uses 7 input changes over 116 ticks. The separate collection objective finds a 3-point route.

```sh
make demo
make verify-replay
make browser
```

The command-line demo writes `.evidence/demo.json` with source and level identity, legal input spans, trace, trigger log, objective, and local timing perturbations. The browser campaign loads the exact saved demo witness and captures its live clear. The release includes the portable Phase Relay run, browser observations, and desktop and mobile screenshots.

## Author and verify

Open **Level lab** to import bounded Beat Path JSON or edit the current source. Use the object inspector for geometry and type. Conditions, movement settings, and provenance fields are editable in the source pane. **Save draft** stores a checksum-bound current and previous version in this browser. **Apply & playtest** validates and invalidates the old planner and route. Imported provenance is shown as unreviewed. After a first-attempt clear, choose **Inspect my clear**, then **Run files** to save or open a source-bound replay. A run file embeds its imported level definition and works when the trace exceeds the URL limit.

| Command | Result |
| --- | --- |
| `make level-check` | Parse and hash the catalog. Set `INPUT=path.json` to check an external file |
| `make solve LEVEL=phase-relay OBJECTIVE=collect` | Plan and save a route using a declared objective |
| `make custom-audit` | Solve and independently replay the original interchange corpus |
| `make verify-replay` | Validate a saved demo or portable run against the independent interpreter |
| `make solve-abstract LEVEL=phase-relay OBJECTIVE=avoid` | Use bounded counterexample-guided refinement on a catalog level |
| `make abstraction-audit verify-abstraction` | Generate and independently verify the frozen refinement evidence |
| `make test` | Dynamics, parser, cycle, and exhaustion checks |
| `make bench` | Planner latency, search graph counters, timing slack, and a hand-authored baseline |
| `make acceptance BUNDLE=.evidence/run-1` | Execute the frozen workload into a new directory |
| `make verify BUNDLE=.evidence/run-1` | Validate an existing bundle and run the independent checks |
| `make negative BUNDLE=.evidence/run-1` | Rehash tampered bundles and invoke the verifier |
| `make docs` | Render the 12 Graphviz diagrams |
| `make release TAG=v0.1.0-preview.4` | Stage source-bound archives and manifest at a clean matching tag |

### Exact optimal input policies

Run `make policy LEVEL=phase-relay OBJECTIVE=events RANK=0` to enumerate
the finite reachable decision graph under explicit bounds. An exact result
counts all equally optimal input histories using decimal arbitrary-precision
integers, reports how many start with each legal decision, and replays the
selected zero-based lexicographic rank. Infeasible is distinct from an
unresolved resource bound; unresolved results do not claim a count or route.

`make verify-policy LEVEL=phase-relay` recomputes the completed receipt using
the independent tick interpreter and checks the source, level identity,
optimal cost, exact count, first decisions, and selected ranked input trace.
Use an explicit local level path for custom authoring; no external level
compatibility is inferred. A prior receipt must be regenerated when the
bound source changes.

Run `make policy-audit` to evaluate the fixed original catalog and objective
contrasts under the published per-case state/step limits. An initially unresolved case is retried once at a separately declared larger bound; both attempts stay in the receipt. The receipt retains
every unresolved case and independently compares all completed outcomes,
counts, first decisions and sampled ranks. It does not assert solvability
outside those limits or claim a 24-hour circuit test.

## Scope

The catalog has 50 original finite tracks including 10 mixed tracks, 50 original interchange examples, 10 impossible fixtures, and the Clockwork Loop circuit. Official Geometry Dash levels and third-party community exports have no certified compatibility. See the [coverage matrix](docs/coverage.md) and [evidence index](docs/evidence.md) for preview gates and pending work.

[Architecture](docs/architecture.md) · [Rules and interchange](docs/domain.md) · [Walkthroughs and recovery](docs/walkthroughs.md) · [Experiment plan](docs/experiment.md) · [Inventory](docs/inventory.md)

### Offline optimal-policy kit

Run `make policy-kit` to build a deterministic source archive with native policy tools, independent verification and the full original-level audit. The hosted CI exercises the extracted kit in a directory without Git history. See [the offline kit guide](docs/policy-kit.md) for exact commands and the distinction between content-bound evidence and the Git-backed CLI.
