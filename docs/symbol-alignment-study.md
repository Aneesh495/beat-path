# Finite affine-gap symbol alignment

This standalone mathematical study uses artificial integer words in the
alphabet 0–15. It does not inspect actual tracks, music, audio, gameplay,
level data, physics, or replay inputs.

A monotone alignment script consists of diagonal operations D (consume one
symbol from each word), L (consume one left symbol), and R (consume one right
symbol). A diagonal costs zero for equal symbols or the specified nonnegative
integer substitution cost. Each maximal same-direction gap run of length k
costs open + k × extend; switching directions starts a new run.

The native JavaScript suffix dynamic program records the minimum remaining
cost and an exact BigInt count for each pair of indices and previous operation.
At ties the counts of distinct optimal child scripts add. A transition budget
counts actual state arcs; exhaustion yields explicit unknown without partial
cost or count. Input words have length at most 128; costs are 0–32.

Independent literal enumeration scores maximal gap blocks rather than using
the producer's state recurrence. All 225 pairs of binary words through
length three under four cost schemes (900 exact controls) agree. At length
64 on each side with zero costs, an independent Delannoy recurrence checks
the exact count of all monotone scripts. A one-transition-short budget returns
unknown.

Remaining scope: canonical rank/unrank, detached independent certificate and
reproducible offline package. This initial milestone does not claim those.

## Canonical optimal script families

The exact optimal family is ordered lexicographically D < L < R. Each
optimal successor owns a contiguous interval of ranks whose size is its
remaining script count. Unranking skips complete intervals; ranking adds the
counts of earlier optimal successors. Both reject invalid/incomplete scripts,
nonoptimal transitions and out-of-range ranks rather than silently returning
partial scripts. BigInt ranks can select the first, last, or an interior
script in the huge zero-cost Delannoy family without materializing it.

## Detached affine-alignment recurrence

A canonical JSON certificate includes the two artificial words, cost
parameters, transition count and every suffix state in ascending index and
previous-operation order. Counts are exact decimal strings. The replay
verifier checks every terminal and each state recurrence independently,
including the work total, rather than invoking the producer. Any omission,
tampering, malformed count, or noncanonical encoding is rejected. The
64×64 zero-cost control carries 12,675 states and certifies the exact
706829476163540077094231781323762631545566527489-script family.

The proof is a finite mathematical statement, not an assertion about
actual musical timing, physical motion or an existing game level.

## Offline isolated package

Generate a deterministic source-only archive and extract it in an empty
directory. No dependencies, actual game or media assets are needed.

```sh
python3 tools/package-symbol-alignment-study.py /tmp/symbol-align.tar.gz
tar -xzf /tmp/symbol-align.tar.gz
node --test test/symbol-alignment.test.mjs test/symbol-alignment-cli.test.mjs
node study/symbol-alignment-cli.mjs align '[0,1]' '[1,0]' 0,0,0
node study/symbol-alignment-cli.mjs proof '[0,1]' '[1,0]' 0,0,0 > proof.json
node study/symbol-alignment-cli.mjs verify < proof.json
node study/symbol-alignment-cli.mjs unrank '[0,1]' '[1,0]' 12 0,0,0
```

All arguments are artificial integer words, not musical notes, track data or
actual player inputs. CLI counts and ranks are decimal strings. The package
acceptance gate rebuilds the archive twice, extracts it, runs the native
suite and detached hard certificate, rejects tampered evidence and checks
the isolated repack is byte-identical.
