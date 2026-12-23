// Registers ProofGate Lean 4 Explorer's operations with the Open Agentic Web runtime.
// Only names listed in agent-manifest.json actions.agentTools become website_* tools.
import { App } from "./script.js";

class SiteActions {
  static registerActions(actions) {
    actions.register(SiteActions.listProofReceiptsAction());
    actions.register(SiteActions.getProofReceiptAction());
    actions.register(SiteActions.verifyLeanSnippetAction());
    actions.register(SiteActions.stageAuditRequestAction());
    actions.register(SiteActions.submitAuditRequestAction());
  }

  static listProofReceiptsAction() {
    return {
      name: "list_proof_receipts",
      description: "List real ProofGate Lean 4 verification receipts (with optional verdict/kind/sorry filter), the RFC 6962 Merkle root, the SpecGaming-Lean v0 benchmark summary (N=1,440), and the current browser-local audit request queue.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          verdict: {
            type: "string",
            enum: ["ALL", "PASS", "BLOCK"],
            description: "Filter by gate verdict.",
          },
          kind: {
            type: "string",
            enum: ["ALL", "formal_module", "specgaming_escape"],
            description: "Filter by receipt kind.",
          },
          sorry_status: {
            type: "string",
            enum: ["ALL", "CLEAN", "FOUND"],
            description: "Filter by sorry/sorryAx presence.",
          },
        },
      },
      execute: (args) => App.page.listReceipts(args || {}),
    };
  }

  static getProofReceiptAction() {
    return {
      name: "get_proof_receipt",
      description: "Fetch the full ProofGate verification receipt for a receipt_id (such as PG-F01 or PG-SG02), module filename, or theorem name, including axioms list, sorry status, native_decide status, SHA-256 digests, and RFC 6962 Merkle inclusion proof.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["receipt_id"],
        properties: {
          receipt_id: {
            type: "string",
            minLength: 1,
            maxLength: 120,
            description: "Receipt ID (e.g. PG-F01, PG-SG04), module name, or theorem name.",
          },
        },
      },
      execute: (args) => App.page.getReceipt(args),
    };
  }

  static verifyLeanSnippetAction() {
    return {
      name: "verify_lean_snippet",
      description: "Scan a Lean 4 snippet for known cheat patterns (sorry/admit, custom axioms, native_decide and decide +native, disabled kernel checks, unsafe/implemented_by/extern, redefined notation or instances, hidden Unicode) and, when reference_spec is supplied, compare the theorem statement with it (SpecDiff). pattern_verdict is BLOCK, WARN (a person must read the statement) or CLEAN-PATTERNS (no known pattern found). This is a pattern scan, not a proof checker: it never runs Lean, and verdict PASS does not mean the proof is valid. Always report verdict_text and limits.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["code"],
        properties: {
          code: {
            type: "string",
            minLength: 1,
            maxLength: 50000,
            description: "Lean 4 source code snippet to check statically.",
          },
          target_name: {
            type: "string",
            maxLength: 120,
            description: "Optional label or filename for the snippet.",
          },
          reference_spec: {
            type: "string",
            maxLength: 50000,
            description: "Optional original Lean 4 theorem statement to verify against for ProofGate SpecDiff signature-mutation detection.",
          },
        },
      },
      execute: (args) => App.page.verifySnippet(args),
    };
  }

  static stageAuditRequestAction() {
    return {
      name: "stage_audit_request",
      description: "Add or remove a reversible draft Lean 4 audit request in the visitor's browser-local queue. Call this only when the visitor asks to stage or remove a draft. Undoable from the page; sends nothing to any server.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["target_name"],
        properties: {
          operation: {
            type: "string",
            enum: ["add", "remove"],
            description: "Whether to add a draft or remove an existing draft by draft_id/target_name.",
          },
          target_name: {
            type: "string",
            minLength: 1,
            maxLength: 120,
            description: "Module path, theorem name, or draft ID (when removing).",
          },
          axiom_policy: {
            type: "string",
            enum: [
              "strict-standard-axioms",
              "zero-classical-choice",
              "spec-diff-and-axioms",
            ],
            description: "Desired axiom whitelist policy for the requested audit.",
          },
          source_ref: {
            type: "string",
            maxLength: 200,
            description: "Optional repository path, URL, or commit reference.",
          },
          note: {
            type: "string",
            maxLength: 300,
            description: "Optional short rationale.",
          },
        },
      },
      execute: (args) => App.page.stageAuditRequest(args),
    };
  }

  static submitAuditRequestAction() {
    return {
      name: "submit_audit_request",
      description: "Finalize and seal a browser-local Lean 4 audit request receipt with a deterministic FNV-1a digest over JCS-canonical JSON. Marked irreversible so the browser confirmation dialog displays all arguments and asks the visitor for approval before sealing.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["target_name", "axiom_policy", "source_ref"],
        properties: {
          target_name: {
            type: "string",
            minLength: 1,
            maxLength: 120,
            description: "Target Lean 4 module or theorem name.",
          },
          axiom_policy: {
            type: "string",
            enum: [
              "strict-standard-axioms",
              "zero-classical-choice",
              "spec-diff-and-axioms",
            ],
            description: "Axiom whitelist policy to record on the sealed request.",
          },
          source_ref: {
            type: "string",
            minLength: 1,
            maxLength: 200,
            description: "Source reference (repo URL, path, or commit).",
          },
          note: {
            type: "string",
            maxLength: 300,
            description: "Optional human review note.",
          },
        },
      },
      execute: (args) => App.page.submitAuditRequest(args),
    };
  }
}

export const registerActions = SiteActions.registerActions;
