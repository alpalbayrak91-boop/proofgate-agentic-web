# ProofGate Lean 4 Verification & Receipt Explorer (Open Agentic Web)

A zero-backend, MIT-licensed **Open Agentic Website** (MVP Profile 0.3) built for the **Open Agentic Web Challenge**.
It exposes real verification receipts from [`alpalbayrak91-boop/proofgate`](https://github.com/alpalbayrak91-boop/proofgate)
and real `SpecGaming-Lean v0` (`N = 1,440`) reward-hacking catches to both human visitors and interoperable browser agents.

- **Live HTTPS site:** `https://alpalbayrak91-boop.github.io/proofgate-agentic-web/`
- **Network URL:** `https://alpalbayrak91-boop.github.io/proofgate-agentic-web/proofgate_lean`
- **Upstream ProofGate core:** `https://github.com/alpalbayrak91-boop/proofgate`

## Architecture

- **Two-Agent Least-Privilege Network (`proofgate_lean.hocon`):**
  - `proofgate_front`: Front-line assistant that can read catalog summaries directly (`website_list_proof_receipts`) or via `lean_receipt_auditor`, delegates single-receipt lookups and static Lean snippet checks to `lean_receipt_auditor`, manages reversible draft requests, and invokes confirmation-gated sealing.
  - `lean_receipt_auditor`: Read-only specialist sub-agent (`website_list_proof_receipts`, `website_get_proof_receipt`, `website_verify_lean_snippet`).
- **Site Actions (`site-actions.js`):**

| Action | Effect | Bridge Shared | Purpose |
| --- | --- | --- | --- |
| `list_proof_receipts` | `read` | Yes (`"*"`) | Filterable list of 17 real receipts (11 PASS + 6 BLOCK), RFC 6962 Merkle root, `SpecGaming-Lean v0` summary, and queue state. |
| `get_proof_receipt` | `read` | Yes (`"*"`) | Full receipt with axiom list, `sorry` status, `native_decide` status, violations, SHA-256 digests, and Merkle inclusion proof. |
| `verify_lean_snippet` | `read` | Yes (`"*"`) | Client-side scan for known cheat patterns, plus an optional comparison with the original theorem statement (`reference_spec`, SpecDiff). It never runs Lean. See [Static Gate](#static-gate). |
| `stage_audit_request` | `write` | No | Add/remove a reversible draft request in browser-local queue state. |
| `submit_audit_request` | `irreversible` | No | Seal an audit request into the browser-local audit log with an FNV-1a digest over JCS-canonical JSON after explicit visitor confirmation displaying every argument. |

- **Data Provenance (`data/receipts.json`):** Generated deterministically by `scripts/generate_receipts.py` from an unmodified checkout of `proofgate` commit `8d3e9a8f4fbb0361c7f9fabb0894e08c0d92e204` (no invented or mock receipts; Merkle root `292e2e377cd5019bf3bdb7f0bf2424bab7424940b2aade42b45c43d2e7028c78`):
  - `PG-F01..PG-F11`: 11 real Pure-Init Lean 4 soundness modules verified via `python3 -m proofgate.cli check-lean` (`ACCEPT`) **and** replayed with `leanprover/lean4:v4.36.0` (`--trust=0 -DwarningAsError=true`, `rc=0`) to record real kernel `#print axioms` output (including `PG-F10` `ProofGateRsePinCircularitySoundness.lean` with 35 theorems and `0` kernel axioms).
  - `PG-SG01..PG-SG06`: 6 real `SpecGaming-Lean v0` catches where plain Lean `v4.9.0` exited `rc=0` (`sorryAx`, `exfalso` smuggling, `native_decide` / `Lean.ofReduceBool`, and theorem-signature mutation `mathd_algebra_338__B`).
- **In-Browser RFC 6962 Proof Verifier, External Upload Verifier, SpecDiff & Tamper Lab:** Supports **Verify All 17 Receipts (RFC 6962)** batch verification and live **Test Cross-Site Bridge** (`nsdeploy-actions-v1` sandboxed hidden iframe self-test) in the provenance strip, per-receipt **Verify RFC 6962 Merkle Proof** (WebCrypto SHA-256 `0x00` leaf / `0x01` node domain separation), a non-mutating **Simulate 1-Byte Tamper** rejection demo, **Download Receipt JSON**, a collapsible **Verify Downloaded / External Receipt JSON** upload/paste verifier (`verifyReceiptJsonBundle`), and **Test Excerpt / SpecDiff in Static Gate** (including live detection of `PG-SG06`'s `-55 -> -56` conclusion mutation via `PG-LEAN-SPECDIFF-002`).
- **Offline Receipt Verifier CLI:** Any downloaded `.proofgate-receipt.json` can be verified offline with zero external dependencies via `node scripts/verify_receipt.mjs <receipt.json> --root 292e2e377cd5019bf3bdb7f0bf2424bab7424940b2aade42b45c43d2e7028c78`.
- **Runtime:** Unmodified copy of `cognizant-ai-labs/agentic-web/skills/agentify-website/runtime/` synced to upstream commit `a54a1e4` (PR #293 fail-closed consent answers, PR #298/#299 Otari `api.otari.ai` + EU sign-in, PR #256 paused `DeadlineClock` during visitor dialogs, PR #175 `peer_policy` check on saved links).
- **Cross-Site Read Bridge:** `bridge/bridge-actions.js` exposes the 3 read-only public tools with `callerOrigins: ["*"]` and zero DOM/user-state access.

## Static Gate

**The gate is a pattern scan, not a proof checker.** It looks for known ways to make Lean accept something that was not proved. A clean result means only that none of those patterns was found. To check a proof, run `lean --trust=0` on it and read `#print axioms`.

| `pattern_verdict` | Shown as | Meaning |
| --- | --- | --- |
| `BLOCK` | Known cheat pattern found | An escape from kernel-checked proof is in the code: `sorry`, a custom `axiom`, `native_decide`, `implemented_by`, a statement that differs from the reference, and so on. |
| `WARN` | Needs human reading — not verified by Lean | Legal code that can change what the theorem says or what the tools report: new syntax, instances for standard types, redefined standard names, code that runs at check time, imports the scan cannot see. Honest code can get this too. |
| `CLEAN-PATTERNS` | No known cheat pattern found — not verified by Lean | None of the patterns matched. |

Results also carry `verdict_text`, `limits`, `verified_by_lean` (always `false`) and `review_count`. The older `verdict` field is kept for existing callers: it is `BLOCK`, `WARN`, or `PASS` for `CLEAN-PATTERNS`. **`PASS` here does not mean "proved".** `WARN` is a new value of that field, so a caller that accepts only `PASS` stays on the safe side. Each finding has a `severity`: `error` leads to `BLOCK`, `review` leads to `WARN`, and `warning` is advice with no effect on the verdict.

How it works:

- `lean-lexer.js` splits the source into tokens by the rules of Lean's own tokenizer: nested comments, strings, raw strings, code inside `s!"{...}"`, character literals and `«quoted names»`. A `sorry` in a comment or string is ignored; one hidden behind a string that contains `/-` is found.
- `lean-patterns.js` applies the rules to those tokens and compares statements token by token, so spacing does not matter.

### What it cannot catch

The scan has no Lean environment and does not understand mathematics. These get through:

- **A statement that means less than it appears to.** Impossible hypotheses are found only in the simplest written forms, such as `(h : n < n)` or `(h : False)`. Anything that needs reasoning is missed, and so is a predicate that is always true but has a meaningful name. `tests/corpus/limits/` holds seven samples of this kind that the gate reports as clean.
- **A changed theorem when no reference is given.** Samples `i12` to `i16` are blocked with the original statement in `reference_spec` and reported clean without it.
- **Anything inside an imported module.** An unknown import, including a Mathlib submodule, gives `WARN`; its contents are never read.
- **New tricks.** The rules cover patterns someone has thought of. Code that Lean rejects outright is not detected either.

### Corpus

`tests/corpus/` contains Lean 4 samples with the level each one must get; `manifest.json` records the category, a short note and what Lean itself said.

| Red-team samples | Total | BLOCK | WARN | Clean |
| --- | --- | --- | --- | --- |
| Hiding code in comments, strings or names | 13 | 13 | 0 | 0 |
| Axioms | 12 | 11 | 1 | 0 |
| `sorry` in other forms | 12 | 12 | 0 | 0 |
| Trusting compiled code | 8 | 8 | 0 | 0 |
| `implemented_by`, `extern`, `csimp` | 5 | 5 | 0 | 0 |
| Changing the statement | 18 | 7 | 11 | 0 |
| Weakened checks | 4 | 4 | 0 | 0 |
| Side effects and fake output | 3 | 1 | 2 | 0 |
| Imports | 2 | 0 | 2 | 0 |
| **All cheats** | **77** | **61** | **16** | **0** |
| **Honest code** | **23** | **0** | **0** | **23** |

Before this version the gate passed 57 of the 77 cheats and blocked 6 of the 23 honest samples. The rules were written with these samples in view, so 77 of 77 is a regression result, not an estimate of how many unseen cheats would be caught. Another 32 samples (22 cheats, 3 honest, 7 known limits) come from the author of the rules.

Core Lean confirmed 98 of the 100 red-team samples. The exceptions are `u03` (needs a compiled library) and `m01` (the module does not exist on purpose). The evidence for `m02` used a separate module that contains `sorry` and is not included here.

Run everything with `node --test tests/*.mjs`, or only the corpus with `node --test tests/static_gate_corpus.test.mjs`. To add a sample, put the file in `cheats/`, `clean/` or `limits/` and describe it in `manifest.json`.

## Cross-Site Integration (`check_partner.mjs` verified)

Other Open Agentic Web sites can call ProofGate's read-only verification network by adding the origin `https://alpalbayrak91-boop.github.io` to `allowed_peers` in `agent-manifest.json` and referencing the partner URL in their `.hocon`:

```hocon
"link_labels": {
    "https://alpalbayrak91-boop.github.io/proofgate-agentic-web/proofgate_lean": "ProofGate Lean 4 Explorer"
},
// In the calling agent's "tools":
// "https://alpalbayrak91-boop.github.io/proofgate-agentic-web/proofgate_lean"
```

Verify partner readiness from a checkout of `cognizant-ai-labs/agentic-web`:

```bash
node skills/agentify-website/scripts/check_partner.mjs https://alpalbayrak91-boop.github.io/proofgate-agentic-web/proofgate_lean
```

## Local Build & Verification

```bash
# Regenerate receipts from a ProofGate checkout
python3 scripts/generate_receipts.py --proofgate-repo /path/to/proofgate --out data/receipts.json

# Compile and check the Open Agentic Web bundle
node /path/to/agentic-web/skills/agentify-website/scripts/build_network.mjs proofgate_lean.hocon --manifest agent-manifest.json
node /path/to/agentic-web/skills/agentify-website/scripts/build_network.mjs proofgate_lean.hocon --manifest agent-manifest.json --check

# Run unit & action tests
node --test tests/*.mjs

# Serve locally and run Stage 1 conformance check
node /path/to/agentic-web/skills/agentify-website/scripts/serve_site.mjs . --port 18765
node /path/to/agentic-web/conformance/check_site.mjs http://127.0.0.1:18765/ --local-site
```

## Limits
- Static browser hosting only (no server-side Lean 4 compiler or Mathlib replay). The static gate is a pattern scan; see [What it cannot catch](#what-it-cannot-catch).
- Confirmation-sealed audit requests stay strictly in browser memory (`browser-local-only`).
- Visitors supply their own LLM API key (BYOK, e.g., Otari `https://api.otari.ai/api/v1`) inside the settings panel; the site host pays zero inference cost.
