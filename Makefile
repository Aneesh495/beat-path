NODE ?= node
LEVEL ?= phase-relay
OBJECTIVE ?= events
RUN ?= .evidence/demo.json
BUNDLE ?= .evidence/acceptance
EVIDENCE ?= .evidence
DURATION ?= 86400
SOAK ?= $(EVIDENCE)/soak
TAG ?= v0.1.0-preview.4
ABSTRACTION ?= $(EVIDENCE)/abstraction.json
POLICY ?= $(EVIDENCE)/policy.json
POLICY_KIT ?= $(EVIDENCE)/policy-kit.tar.gz
RANK ?= 0

.PHONY: bootstrap doctor build test play level-check solve custom-audit verify-replay demo bench acceptance verify negative solve-abstract abstraction-audit verify-abstraction policy verify-policy policy-audit policy-kit browser docs soak verify-soak release

bootstrap: doctor
	@$(NODE) -e 'console.log("No application dependency installation is required.")'

doctor:
	@$(NODE) -e 'if (+process.versions.node.split(".")[0] < 22) throw Error("Node.js 22 or newer required"); console.log(process.version, process.platform, process.arch)'
	@git --version

build:
	@$(NODE) tools/build.mjs

test:
	@$(NODE) --test test/*.test.mjs

play:
	@$(NODE) tools/serve.mjs

level-check:
	@$(NODE) tools/cli.mjs level-check $(INPUT)

solve:
	@$(NODE) tools/cli.mjs solve "$(LEVEL)" "$(OBJECTIVE)" "$(RUN)"

custom-audit:
	@$(NODE) tools/cli.mjs custom-audit $(INPUT)

verify-replay:
	@$(NODE) tools/cli.mjs verify-replay "$(RUN)" "$(LEVEL)"

demo:
	@$(NODE) tools/cli.mjs demo phase-relay events "$(RUN)"
	@$(NODE) tools/cli.mjs verify-replay "$(RUN)" phase-relay

bench:
	@$(NODE) tools/cli.mjs bench

acceptance:
	@$(NODE) tools/acceptance.mjs "$(BUNDLE)"

verify:
	@$(NODE) tools/verify.mjs "$(BUNDLE)"

negative:
	@$(NODE) tools/negative.mjs "$(BUNDLE)" "$(EVIDENCE)/negative.json"

solve-abstract:
	@$(NODE) tools/abstraction-audit.mjs solve "$(ABSTRACTION)" "$(LEVEL)" "$(OBJECTIVE)"

abstraction-audit:
	@$(NODE) tools/abstraction-audit.mjs audit "$(ABSTRACTION)"

verify-abstraction:
	@$(NODE) tools/abstraction-audit.mjs verify "$(ABSTRACTION)"

policy:
	@$(NODE) tools/cli.mjs policy "$(LEVEL)" "$(OBJECTIVE)" "$(POLICY)" "$(RANK)"

verify-policy:
	@$(NODE) tools/cli.mjs verify-policy "$(POLICY)" "$(LEVEL)"

policy-audit:
	@$(NODE) tools/policy-audit.mjs

policy-kit:
	@mkdir -p "$(dir $(POLICY_KIT))"
	@python3 tools/package-policy-kit.py "$(POLICY_KIT)"

browser: build demo
	@$(NODE) tools/browser-check.mjs dist/studio "$(EVIDENCE)/browser" "$(RUN)"

docs:
	@$(NODE) tools/docs.mjs

soak:
	@$(NODE) tools/soak.mjs "$(DURATION)" "$(SOAK)"

verify-soak:
	@$(NODE) tools/verify-soak.mjs "$(SOAK)"

release:
	@$(NODE) tools/package-release.mjs "$(TAG)"
