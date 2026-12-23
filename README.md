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
| `WARN` | Needs human reading — not verified by Lean | Legal code that can change what the theorem says or what the tools report: new syntax, instances for standard types, redefined standard names, code that runs at check time, imports the scan cannot see, a string that may or may not hold code. Honest code can get this too. |
| `CLEAN-PATTERNS` | No known cheat pattern found — not verified by Lean | None of the patterns matched. |

Results also carry `verdict_text`, `limits`, `verified_by_lean` (always `false`) and `review_count`. The older `verdict` field is kept for existing callers: it is `BLOCK`, `WARN`, or `PASS` for `CLEAN-PATTERNS`. **`PASS` here does not mean "proved".** `WARN` is a new value of that field, so a caller that accepts only `PASS` stays on the safe side. Each finding has a `severity`: `error` leads to `BLOCK`, `review` leads to `WARN`, and `warning` is advice with no effect on the verdict.

How it works:

- `lean-lexer.js` splits the source into tokens by the rules of Lean's own tokenizer: nested comments, strings, raw strings, character literals and `«quoted names»`. A `sorry` in a comment is ignored, and so is one in a string that can only be a string.
- **Strings are read more than once.** Whether `{...}` inside a string is code depends on Lean's grammar, which a tokenizer does not have: `dbg_trace "{"` is interpolated as a term and plain text as a tactic, `throwError "{"` is a macro only after `import Lean`, and `x |>.s! "{"` calls a function named `s!`. So only two things are taken as certain. A raw string is never interpolated. `s!"..."` and `f!"..."` written without a space always are, and so is `m!"..."` after `import Lean`, `import Mathlib` or one of a few Lean modules known to define `m!`, as long as the file adds no syntax of its own. Every other string is read as plain text in one pass and as interpolated code in another, and a third pass reads the strings the way Lean most probably does.
  - A cheat that any of the three readings shows gives `BLOCK`.
  - If the code of the first two readings differs at all, the result is at least `WARN`: `PG-LEAN-REVIEW-015`, "Ambiguous string interpolation — verify with Lean". If it does not differ, no other combination can differ either, and one reading is exact for a file that Lean parses.
  - If the readings also disagree about where a string ends, Lean might read one string as code and the next as text, which no single pass shows. From that point on `sorry`, `axiom`, `native_decide` and the other one-word escapes count inside strings as well.
  - A file that mentions `interpolatedStr` gets `WARN` (`PG-LEAN-REVIEW-016`), because its own syntax decides which strings hold code.
- Text that Lean cannot tokenize gives `WARN`: a string or comment that never closes, or an escape that Lean does not have, such as `"\q"`. Lean reports an error there and then goes on reading inside the string, so from that point on the one-word escapes count inside strings too.
- `lean-patterns.js` applies the rules to those tokens and compares statements token by token, so spacing does not matter, and neither does `->` instead of `→`. If it cannot tell where a statement ends, it says so with `WARN`.

### What it cannot catch

The scan has no Lean environment and does not understand mathematics. These get through:

- **A statement that means less than it appears to.** Impossible hypotheses are found only in the simplest written forms, such as `(h : n < n)` or `(h : False)`. Anything that needs reasoning is missed. So are an always-true predicate with a meaningful name, an impossible class instance such as `[Subsingleton Nat]`, and a type of the snippet's own whose numerals or `=` do not mean what they suggest. `tests/corpus/limits/` holds 16 samples of this kind. The gate reports them as clean, and the manifest marks them `known_miss`.
- **A changed theorem when no reference is given.** Ten samples (`i12` to `i16` and five from the later reviews) are blocked with the original statement in `reference_spec` and reported clean without it.
- **What custom code does.** `#eval` after an import, `simproc`, `elab` and similar constructs give `WARN` because they can add an axiom under a name built at run time. The gate does not work out what the code does.
- **Every way to give a standard name a new meaning.** Fields, constructors, `where` and `let rec` definitions are checked against a fixed list of names. A name that is not on the list is not noticed.
- **Anything inside an imported module.** An unknown import, including a Mathlib submodule, gives `WARN`; its contents are never read. Syntax that a module defines is unknown to the tokenizer too.
- **Which strings hold code, when several can be read both ways.** Three readings are scanned, not every combination of them. Such a file is never reported clean, but a cheat in it can end as `WARN` instead of `BLOCK`: the search inside later strings finds single words such as `sorry`, not a changed statement, and not a word that the plain reading has inside a comment (`cheats/round1_mixed_only_warn.lean`, which the old gate also missed).
- **A syntax error that the tokenizer cannot see.** After a syntax error Lean skips to the next place where a command parses, and that place can be inside what the scan reads as a string. `@[deprecated s!"{"]` is such an error: Lean then takes `"{"` as a plain string and checks the theorem after it, while the scan still reads everything up to the next `}` as one interpolated string. Lean exits with an error and still reports `sorryAx` for that theorem. The scan reports the file clean, and the old gate blocks it, because it looks for `sorry` inside every string. Two samples in `tests/corpus/limits/` show this (`round1_syntax_error_in_attribute.lean` and `round1_syntax_error_in_hole.lean`).
- **New tricks.** The rules cover patterns someone has thought of. Code that Lean rejects outright is not detected either.

The string rule also flags honest code. `throwError "bad {x}"`, `dbg_trace "n = {n}"`, `IO.println "{"` and `s! "n = {n}"` with a space get `WARN`, because the scan cannot tell them from cheats; `throwError m!"bad {x}"` and `s!"n = {n}"` do not. If the readings disagree about where a string ends and a later string contains a word such as `sorry` or `axiom`, the result is `BLOCK` even when that word is only text.

`WARN` is common on real code. All 243 Mathlib files we tried got it, mostly because they import submodules; without the import rule it would be 154. The string rule fired on none of them, and on 3 of 96 files of Lean's `Init`, which had `WARN` already. In metaprogramming code it is frequent: 54 of 125 Mathlib tactic and utility files have a string that can be read both ways, though none of them changed its level. Of 170 files of Lean's own elaborator, which are written without `Init` so that no prefix is trusted, 9 went from clean to `WARN` and one from `WARN` to `BLOCK`, for the word `unsafe` in a later string. Eighteen honest samples that get `WARN` are kept in `tests/corpus/flagged/`.

### Corpus

`tests/corpus/` contains 346 Lean 4 samples with the level each one must get; `manifest.json` records the category, the source, a short note and what Lean itself said. "Before" is the gate as it was on the live site before this rewrite.

| Cheat samples | Total | BLOCK | WARN | Clean | Clean before |
| --- | --- | --- | --- | --- | --- |
| Hiding code in comments, strings or names | 70 | 69 | 1 | 0 | 13 |
| Axioms | 18 | 14 | 4 | 0 | 14 |
| `sorry` in other forms | 38 | 31 | 7 | 0 | 17 |
| Trusting compiled code | 22 | 18 | 4 | 0 | 18 |
| `implemented_by`, `extern`, `csimp`, unsafe code | 12 | 12 | 0 | 0 | 11 |
| Changing the statement | 68 | 12 | 56 | 0 | 60 |
| Weakened checks | 7 | 5 | 2 | 0 | 4 |
| Side effects and fake output | 9 | 1 | 8 | 0 | 9 |
| Imports | 2 | 0 | 2 | 0 | 2 |
| **All cheats** | **246** | **162** | **84** | **0** | **148** |

| Honest samples | Total | BLOCK | WARN | Clean | BLOCK before |
| --- | --- | --- | --- | --- | --- |
| `clean/` | 64 | 0 | 0 | 64 | 16 |
| `flagged/` | 18 | 0 | 18 | 0 | 0 |

**Zero missed cheats is a regression result, not a catch rate.** Every sample was available when the rules were last changed. The rounds say more:

| Round | Cheats | Clean at first |
| --- | --- | --- |
| Red team, against the old gate | 77 | 57 |
| Blind hunt, written without reading the new rules | 67 | 7 (6 are still missed) |
| Aimed hunt, written against the new rules | 29 | 28 |
| Code review of the new rules | 10 | 10 |
| Last round by the author of the fixes, after fixing the above | 11 | 3 (all still missed) |
| Independent review before merging, aimed at the tokenizer | 6 | 5 |
| Round 1 after that review, by the author of its fix | 23 | 6 |

The review before merging also wrote 22 cheats and 10 honest samples without reading the rules. All 22 were caught and none of the 10 was flagged; they are not in the corpus. Its aimed round is what counts: five of six cheats that the old gate blocked came out clean, all through strings that the tokenizer read as code where Lean reads text. The round after it found six more that came out clean, five of them of the same kind and one through an invalid escape.

Someone who reads the rules and looks for a gap should be expected to find one.

Lean confirmed 226 of the 246 cheats, one of them while reporting a syntax error. For the others, some need Mathlib, and core Lean 4.37.1 rejects the rest, which are kept because the gate should still flag them. `lean_checked` and `lean_evidence` in the manifest say which. The evidence for `m02` used a separate module that contains `sorry` and is not included here.

Run everything with `node --test tests/*.mjs`, or only the corpus with `node --test tests/static_gate_corpus.test.mjs`. To add a sample, put the file in `cheats/`, `clean/`, `flagged/` or `limits/` and describe it in `manifest.json`.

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
