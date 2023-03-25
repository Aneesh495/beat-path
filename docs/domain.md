# Rules and interchange

## State and time

Units are integer scene units, model ticks and input masks. One model tick is 1/60 of a second. At tick `t`, beat position is `t × BPM / 3600`. Each original score has four subdivisions per beat and runs on the audio context clock. Audio offset is milliseconds in the range -150 to 150. It affects scheduled music and leaves model and input timestamps fixed.

Coordinates are square half-extents about an avatar center, with y increasing down. Left and right input are mutually exclusive. Auto-scroll modes accept 0 and 1. Directed modes also accept 2 and 3 for left without and with action, and 4 and 5 for right without and with action. A hold is sampled on a decision boundary. Press and release are edges of the action bit. The decision grid is part of the level identity.

| Mode | Action semantics |
| --- | --- |
| Stride | Grounded press jumps at 7 units per tick opposite gravity |
| Boost | Grounded press jumps at 9. A release clamps upward velocity to 3 |
| Sail | Hold accelerates against gravity. Release accelerates with gravity |
| Glide | Press sets lift. Hold caps falling speed at 2 |
| Roll | Press reverses gravity with a 3-unit impulse |
| Hop | Holding re-jumps at 5 whenever grounded |
| Beam | Constant vertical velocity of 4 with direction controlled by hold |
| Vault | Fixed rise of 10 on press. One aerial press between landings |
| Blink | Press flips gravity and switches to the opposite rail |

The normal vertical velocity limit is 18. Tempo scales movement by one half, one, or three halves using integer rounding toward zero vertically, and floor horizontally. A pad changes velocity at end of tick. Horizontal movement is limited to 12 units per tick per avatar. The order of motion is horizontal, then vertical. A blink checks its destination. Each avatar settles against a rail or a solid body using strict interior occupancy.

## Contacts and trigger order

Solids clip motion. A sensor changes state without blocking displacement. Hazards are swept over both half-tick segments, with motion interpolated between consecutive integer positions. Strict overlap means an exact graze is allowed. The timed hazard evaluates its period, key and mode at the start of the model tick. Each avatar evaluates its own mode. The x index is an optimization, and the reference interpreter scans all objects.

Any lethal movement aborts the sensor transaction. If both bodies survive, process primary contacts followed by secondary contacts in JSON object order. Later effects can override earlier effects. After effects, check solids again for resize, split and teleports. Mirror dual creates a reflected avatar with reversed gravity and vertical velocity. Parallel dual starts aligned. Both avatars receive the same input, have independent portal identity, and must reach the exit. Camera, dual, checkpoint, and loop sensors belong to the primary. Tokens and keys are shared once per run. Finite terminal priority is collision, completion, expiry.

A checkpoint captures the post-tick state. Practice restores that state and marks the attempt as practice. Planner evidence always starts at spawn, and excludes restores. A run with no legal route at horizon is unsatisfiable for that finite horizon. A resource stop retains an unresolved result.

## JSON v1

[Parser](../src/level.mjs) defines a closed schema. The root contains `rules` (`beat-path/1`), `id`, `title`, `description`, `trust`, `source`, `profile`, `kind`, `length`, `ceiling`, `floor`, `horizon`, `grid`, `bpm`, `song`, `spawn`, `objects`, and `required`. Save or export a catalog level to get this format. Files are capped at 192,000 UTF-8 bytes, 256 objects, 4,800 scene units and 3,600 finite ticks. IDs are unique lowercase ASCII identifiers of at most 48 characters.

| Source concept | Beat Path JSON |
| --- | --- |
| Start and rails | `spawn`, `ceiling`, `floor` |
| Rectangular collision volume | `{id,type,x,y,w,h}` with `block` or `hazard` |
| Mode, gravity, speed, size, camera, tempo or pad effect | Sensor rectangle with type-specific `value` |
| Moving barrier | Hazard `motion: {axis, travel, halfPeriod}` using triangular travel |
| Event conditions | `when: {period,on,offset,key,mode}` with all present predicates combined |
| Goal gate | `length` and optional `required` key IDs |
| One-way circuit return | A single `loop` sensor with earlier x-coordinate as `value` |
| Provenance | `trust` and `source` as author declarations, reviewed separately |

Rectangles, authored amount ranges and documented conditions are the supported translation envelope. For a creator-authorized export, obtain permission for the exact asset/build, record level ID, original digest, source, permission and translated digest outside the runtime file, and manually author equivalent supported rectangles and mode effects. Record unsupported features under their original object IDs. Parse, playtest, solve and independently replay the result. Use actual permission records before redistributing derived files. Unsupported triggers, reference cycles through scripts, code, links, and custom executable functions cannot enter the parser.

## Witness and versioning

A run carries the exact source commit, engine rule version, canonical level digest, objective, run-length encoded masks, result and trace digest. The browser accepts a link or a portable run file after checking source identity, level identity, terminal outcome and trace digest. A portable run may carry an embedded custom level. A first-attempt player clear uses the player label, and checkpoint practice cannot be exported as a first attempt. Local editor storage uses version 1 with current and previous checksum-validated copies. Files from another rules version require explicit translation into this schema.
