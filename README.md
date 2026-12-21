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
| `list_proof_receipts` | `read` | Yes (`"*"`) | Filterable list of 14 real receipts, RFC 6962 Merkle root, `SpecGaming-Lean v0` summary, and queue state. |
| `get_proof_receipt` | `read` | Yes (`"*"`) | Full receipt with axiom list, `sorry` status, `native_decide` status, violations, SHA-256 digests, and Merkle inclusion proof. |
| `verify_lean_snippet` | `read` | Yes (`"*"`) | Deterministic client-side Layer-1 static Lean 4 gate (`sorry`/`admit`, `native_decide`, `debug.skipKernelTC`, custom `axiom`, `unsafe`, Trojan BiDi/Tag Unicode). |
| `stage_audit_request` | `write` | No | Add/remove a reversible draft request in browser-local queue state. |
| `submit_audit_request` | `irreversible` | No | Seal an audit request into the browser-local audit log with an FNV-1a digest over JCS-canonical JSON after explicit visitor confirmation displaying every argument. |

- **Data Provenance (`data/receipts.json`):** Generated deterministically by `scripts/generate_receipts.py` from an unmodified checkout of `proofgate` (no invented or mock receipts):
  - `PG-F01..PG-F08`: 8 real Pure-Init Lean 4 soundness modules verified statically via `python3 -m proofgate.cli check-lean`.
  - `PG-SG01..PG-SG06`: 6 real `SpecGaming-Lean v0` catches where plain Lean `v4.9.0` exited `rc=0` (`sorryAx`, `exfalso` smuggling, `native_decide` / `Lean.ofReduceBool`, and theorem-signature mutation `mathd_algebra_338__B`).
- **Runtime:** Unmodified copy of `cognizant-ai-labs/agentic-web/skills/agentify-website/runtime/`.
- **Cross-Site Read Bridge:** `bridge/bridge-actions.js` exposes the 3 read-only public tools with `callerOrigins: ["*"]` and zero DOM/user-state access.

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
- Static browser hosting only (no server-side Lean 4 compiler or Mathlib replay).
- Confirmation-sealed audit requests stay strictly in browser memory (`browser-local-only`).
- Visitors supply their own LLM API key (BYOK, e.g., Otari `https://api.otari.ai/api/v1`) inside the settings panel; the site host pays zero inference cost.
