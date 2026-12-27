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
