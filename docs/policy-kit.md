# Offline optimal policy kit

Build from a reviewed checkout:

    python3 tools/package-policy-kit.py policy-kit.tar.gz

The archive contains the exact finite-level catalog, native solver, independent
reference, and policy claim verifier. It excludes the browser, audio and source
history. Repeated builds from identical file bytes are deterministic.

Extract outside the checkout and run, with Node 22 or newer:

    node tools/policy-kit.mjs identity
    node tools/policy-kit.mjs policy broken-meter events 0 > receipt.json
    node tools/policy-kit.mjs verify receipt.json broken-meter
    node tools/policy-kit.mjs audit > campaign.json
    node --test test/optimal-policy.test.mjs

The kit checks all listed source bytes against its manifest before commands.
Receipts use a content-bound SHA-256 identity, not a Git commit. Compare the
archive checksum or manifest identity with a trusted publisher separately;
a self-consistent manifest is not proof of authorship. The existing Git-backed
CLI still requires actual source history and does not accept kit identities.
The audit preserves finite budgets and does not call external services. An
unresolved search is never reported as a completed proof.
