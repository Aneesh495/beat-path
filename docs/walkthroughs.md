# Walkthroughs and recovery

## See the split in Phase Relay

Run `make demo` to save the legal input sequence and independently replay it. Run `make play`. Select the **mirror on** entry in the route log to inspect both avatars at tick 52. The shaded shutter intervals use the hazard's authored period and phase. **Replay route** should end at tick 116. The [course definition](../levels/relay.mjs) has the shutter geometry and portal order. [The browser scenario](../tools/browser-check.mjs) captures the split and loads the exact released witness from its portable run file before playing it to the terminal tick.

## Inspect score and timing independently

Run `make solve OBJECTIVE=collect RUN=.evidence/collect.json` and `make solve OBJECTIVE=avoid RUN=.evidence/avoid.json`. Inspect both files for their mask spans and score. Verify each using `make verify-replay RUN=...`. In the studio, change the objective to see the route log update. The [objective evaluator](../src/solver.mjs) and [reference reverse graph](../tools/reference.mjs) use independently implemented comparisons. Timing slack checks perturb one input edge at a time by one decision grid unit in each direction.

## Audit a spurious abstract route

Run `make abstraction-audit verify-abstraction`. In the resulting JSON, inspect a Phase Relay counterexample. The actual prefix and the representative prefix reach the same abstract block. The next mask takes them to different successor blocks. The planner splits that predecessor along the exact states that enable the proposed target. See [the planner](../src/abstraction.mjs) and [the independent verifier](../tools/abstraction-audit.mjs).

## Build a level from an original track

Select an original track, open **Level lab**, and export its JSON. Add an object using the inspector. A condition can be applied in the JSON pane, where parser diagnostics identify the object and offending field. Save a draft then apply and playtest. For a CLI check, run `make level-check INPUT=your-file.json` and `make solve LEVEL=your-file.json`. See [the object inspector](../web/editor.mjs) and [schema checks](../src/level.mjs).

## Recover a draft or an interrupted attempt

A collision after a checkpoint enables **Use checkpoint**. This restores the post-trigger state and marks the result as practice. A reset starts a new attempt. An unsaved malformed editor buffer can be discarded with **Reopen draft**. If the current draft's digest fails, the previous copy is verified before use. For a cancelled solver run, choose **Solve** to start a fresh worker. To continue from a paused first-attempt player run, use **Replan here**. See the [playback state machine](../web/transport.mjs) and [editor recovery](../web/editor.mjs).

## Evidence incident runbook

Keep failing JSON and exit status in their original folder. Start another acceptance run at a new path. Compare `protocol.json`, `summary.json`, then the job key in `runs.json`. Verify from the recorded source commit. For manifest mismatch, download the assets again and check `SHA256SUMS`; for semantic mismatch, replay the job and inspect the first differing tick. For a bound timeout, preserve the unresolved case under its original budget. A larger budget is a separate experiment.

For blocked audio, turn it on in a browser interaction and verify the audio context is available. The software clock can run independently. For a failed publisher or GitHub storage check, keep the draft and its exact tag private, correct the failure, and rerun the same tag workflow only while the tag resolves to the same source.

For a soak continuity failure, retain the intervals and terminal JSON. Run a new attempt after resolving sleep or scheduling interruptions. Each attempt starts at zero and is checked separately.
