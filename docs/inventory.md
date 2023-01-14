# Source, data, assets and dependencies

| Item | Version or identity | Role and limits | License or origin |
| --- | --- | --- | --- |
| Beat Path code | Git commit, rules v1 | Authoring, simulation, search, rendering and evidence | Original project source, no third-party application code |
| Authored levels | Canonical SHA-256 per level | 50 finite authored levels and original circuit | Beat Path original JSON definitions |
| Interchange studies | Canonical SHA-256 per level | 50 independently authored custom-format cases | Beat Path original |
| Negative fixtures | Canonical SHA-256 per level | 10 exact infeasibility controls | Beat Path original |
| Relay, Tunnel, Glass | Definitions in `web/music.mjs` | Original synthesized sequences with no samples | Beat Path original |
| Runtime graphics | Git commit | Procedural canvas geometry, HTML/CSS and system fonts | Beat Path original scene, system fonts under their platform terms |
| Node.js | >=22, recorded per run | Standard library for CLI, JSON, SHA-256, HTTP and DevTools client | [Node.js license](https://github.com/nodejs/node/blob/main/LICENSE) |
| Chrome / Chromium | Recorded user agent in browser evidence | Browser runtime and optional headless verification | [Chromium license](https://chromium.googlesource.com/chromium/src/+/main/LICENSE), Chrome runtime subject to its terms |
| Graphviz `dot` | 12 editable graphs, version printed on render | Documentation diagrams only | [Eclipse Public License](https://graphviz.org/license/) |
| GitHub Actions checkout and Node setup | v4 workflow references | Hosted source checkout and Node setup | [checkout license](https://github.com/actions/checkout/blob/main/LICENSE), [setup-node license](https://github.com/actions/setup-node/blob/main/LICENSE) |
| Git and GitHub CLI | Versions from release runner | Source identity, staged release, host verification | [Git](https://git-scm.com/about/free-and-open-source), [GitHub CLI](https://github.com/cli/cli/blob/trunk/LICENSE) |

No original input comes from official or third-party game files. The project has no package dependency tree and uses no camera, microphones, account credentials or external endpoint at runtime.
