// Public read-only actions shared with other Open Agentic Web sites via bridge/action-bridge.html.
// Runs in a hidden frame with no page DOM; reads static receipts.json directly.
import {
  filterReceipts,
  findReceipt,
  loadReceiptsData,
  summarizeReceipt,
  verifyLeanSnippetStatic,
} from "../verifier-core.js";

class BridgeActions {
  static EVERY_SITE = ["*"];
  static cachedData = null;

  static async getData() {
    if (!BridgeActions.cachedData) {
      BridgeActions.cachedData = await loadReceiptsData();
    }
    return BridgeActions.cachedData;
  }

  static registerActions(actions) {
    actions.register({
      name: "list_proof_receipts",
      description: "List real public ProofGate Lean 4 verification receipts, RFC 6962 Merkle root, and SpecGaming-Lean v0 benchmark summary. Read-only.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          verdict: { type: "string", enum: ["ALL", "PASS", "BLOCK"] },
          kind: { type: "string", enum: ["ALL", "formal_module", "specgaming_escape"] },
          sorry_status: { type: "string", enum: ["ALL", "CLEAN", "FOUND"] },
        },
      },
      execute: async (args) => {
        const data = await BridgeActions.getData();
        const filtered = filterReceipts(data, args || {});
        return {
          ok: true,
          source_repo: data.source_repo,
          source_commit: data.source_commit,
          merkle_root: data.merkle_root,
          total_receipts: data.receipt_count,
          matched_count: filtered.length,
          receipts: filtered.map(summarizeReceipt),
          benchmark: data.benchmark,
        };
      },
    });

    actions.register({
      name: "get_proof_receipt",
      description: "Fetch the full public ProofGate verification receipt for a receipt_id, module filename, or theorem name, including axioms, sorry status, hashes, and Merkle proof. Read-only.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["receipt_id"],
        properties: {
          receipt_id: { type: "string", minLength: 1, maxLength: 120 },
        },
      },
      execute: async (args) => {
        const data = await BridgeActions.getData();
        return findReceipt(data, args && args.receipt_id);
      },
    });

    actions.register({
      name: "verify_lean_snippet",
      description: "Scan a Lean 4 snippet for known cheat patterns and, when reference_spec is supplied, compare the theorem statement with it (SpecDiff). pattern_verdict is BLOCK, WARN (a person must read the statement) or CLEAN-PATTERNS (no known pattern found). This is a pattern scan, not a proof checker: it never runs Lean, and verdict PASS does not mean the proof is valid. Always report verdict_text and limits. Read-only.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["code"],
        properties: {
          code: { type: "string", minLength: 1, maxLength: 50000 },
          target_name: { type: "string", maxLength: 120 },
          reference_spec: {
            type: "string",
            maxLength: 50000,
            description: "Optional original Lean 4 theorem statement to verify against for ProofGate SpecDiff signature-mutation detection.",
          },
        },
      },
      execute: (args) =>
        verifyLeanSnippetStatic(
          args && args.code,
          (args && args.target_name) || "snippet.lean",
          (args && args.reference_spec) || ""
        ),
    });
  }
}

export const registerActions = BridgeActions.registerActions;
