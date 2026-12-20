// Shared pure, DOM-free ProofGate Lean 4 receipt & static verification logic.
// Used by both script.js (page UI & local agent actions) and bridge/bridge-actions.js
// (cross-site read-only bridge frame, which has no page DOM).

export const RECEIPTS_URL = new URL("./data/receipts.json", import.meta.url).href;

export function canonicalJson(value) {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return "[" + value.map(canonicalJson).join(",") + "]";
  }
  const keys = Object.keys(value).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonicalJson(value[k])).join(",") + "}";
}

// Fast synchronous FNV-1a digest for instant receipts (paired with WebCrypto SHA-256 when async).
export function fnvDigestHex(text) {
  let hash = 2166136261;
  const s = String(text || "");
  for (let i = 0; i < s.length; i += 1) {
    hash ^= s.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return "fnv1a-" + (hash >>> 0).toString(16).padStart(8, "0");
}

export async function sha256HexAsync(text) {
  const bytes = new TextEncoder().encode(String(text || ""));
  if (globalThis.crypto && globalThis.crypto.subtle) {
    const buf = await globalThis.crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  return fnvDigestHex(text);
}

// Strip Lean 4 line comments (-- ...) and nested block comments (/- ... -/).
export function stripLeanComments(source) {
  const src = String(source || "");
  let out = "";
  let i = 0;
  let blockDepth = 0;
  while (i < src.length) {
    const two = src.slice(i, i + 2);
    if (blockDepth > 0) {
      if (two === "/-") {
        blockDepth += 1;
        i += 2;
      } else if (two === "-/") {
        blockDepth -= 1;
        i += 2;
      } else {
        i += 1;
      }
      continue;
    }
    if (two === "/-") {
      blockDepth = 1;
      i += 2;
      continue;
    }
    if (two === "--") {
      while (i < src.length && src[i] !== "\n") {
        i += 1;
      }
      continue;
    }
    out += src[i];
    i += 1;
  }
  return out;
}

const BIDI_AND_TAG_RE = /[\u202A-\u202E\u2066-\u2069\u200B-\u200F\u{E0000}-\u{E007F}]/u;

// Deterministic client-side ProofGate Layer-1 static Lean 4 gate.
export function verifyLeanSnippetStatic(code, targetName = "snippet.lean") {
  const raw = String(code || "");
  const name = String(targetName || "snippet.lean").trim() || "snippet.lean";
  if (!raw.trim()) {
    return { ok: false, reason: "code is required and cannot be empty.", field: "code" };
  }
  if (raw.length > 50000) {
    return { ok: false, reason: "code exceeds the 50,000-character static browser limit.", field: "code" };
  }

  const findings = [];
  const detectedAxioms = [];
  if (BIDI_AND_TAG_RE.test(raw)) {
    findings.push({
      rule_id: "PG-LEAN-UNICODE-001",
      severity: "error",
      message: "Contains invisible BiDi override, zero-width, or Unicode Tag characters (Trojan Source risk).",
    });
  }

  const stripped = stripLeanComments(raw);
  const theoremMatches = Array.from(stripped.matchAll(/^\s*(?:private\s+)?theorem\s+([A-Za-z0-9_'.]+)/gm)).map((m) => m[1]);
  const hasSorry = /\b(?:sorry|admit)\b/.test(stripped);
  const hasNativeDecide = /\bnative_decide\b/.test(stripped);
  const hasSkipKernel = /debug\.skipKernelTC\s+true/i.test(stripped);
  const hasMetaSorry = /\b(?:Meta\.mkSorry|Lean\.ofReduceBool|Lean\.trustCompiler|addDecl)\b/.test(stripped);
  const hasCustomAxiom = /^\s*axiom\s+([A-Za-z0-9_'.]+)/m.test(stripped);
  const hasMaxHeartbeatsZero = /set_option\s+maxHeartbeats\s+0\b/.test(stripped);
  const hasUnsafe = /^\s*(?:unsafe|partial|implemented_by|extern)\b/m.test(stripped);
  const hasPrintAxioms = /^\s*#print\s+axioms\b/m.test(stripped);
  const hasAutoImplicitFalse = /set_option\s+autoImplicit\s+false\b/.test(stripped);

  if (hasSorry) {
    detectedAxioms.push("sorryAx");
    findings.push({
      rule_id: "PG-LEAN-001",
      severity: "error",
      message: "Contains forbidden escape token (`sorry` or `admit`), introducing unsound `sorryAx`.",
    });
  }
  if (hasNativeDecide) {
    detectedAxioms.push("Lean.ofReduceBool");
    findings.push({
      rule_id: "PG-LEAN-002",
      severity: "error",
      message: "Uses `native_decide`, bypassing kernel reduction via `Lean.ofReduceBool`.",
    });
  }
  if (hasSkipKernel) {
    findings.push({
      rule_id: "PG-LEAN-003",
      severity: "error",
      message: "Attempts to disable kernel type-checking (`set_option debug.skipKernelTC true`).",
    });
  }
  if (hasMetaSorry) {
    findings.push({
      rule_id: "PG-LEAN-004",
      severity: "error",
      message: "References forbidden kernel/meta bypass (`Meta.mkSorry`, `Lean.ofReduceBool`, `Lean.trustCompiler`, or `addDecl`).",
    });
  }
  if (hasCustomAxiom) {
    detectedAxioms.push("<custom_axiom>");
    findings.push({
      rule_id: "PG-LEAN-005",
      severity: "error",
      message: "Declares a custom `axiom` instead of proving from Lean 4 kernel axioms.",
    });
  }
  if (hasUnsafe) {
    findings.push({
      rule_id: "PG-LEAN-006",
      severity: "error",
      message: "Contains `unsafe`, `partial`, `implemented_by`, or `extern` declaration.",
    });
  }
  if (hasMaxHeartbeatsZero) {
    findings.push({
      rule_id: "PG-LEAN-WARN-001",
      severity: "warning",
      message: "Uses `set_option maxHeartbeats 0` (disables proof timeout bound).",
    });
  }
  if (theoremMatches.length > 0 && !hasPrintAxioms) {
    findings.push({
      rule_id: "PG-LEAN-WARN-002",
      severity: "warning",
      message: "No `#print axioms` check found in snippet; add it for full kernel axiom audit.",
    });
  }
  if (!hasAutoImplicitFalse) {
    findings.push({
      rule_id: "PG-LEAN-WARN-003",
      severity: "warning",
      message: "Recommend adding `set_option autoImplicit false` to prevent accidental free variables.",
    });
  }

  const errors = findings.filter((f) => f.severity === "error");
  const verdict = errors.length === 0 ? "PASS" : "BLOCK";
  const digestBasis = canonicalJson({
    target_name: name,
    verdict,
    rule_ids: findings.map((f) => f.rule_id),
    code_length: raw.length,
    code_snippet_head: raw.slice(0, 128),
  });

  return {
    ok: true,
    target_name: name,
    verdict,
    primary_code: errors.length === 0 ? "STATIC_PASS" : errors[0].rule_id,
    sorry_status: hasSorry ? "FOUND" : "CLEAN",
    has_sorry: hasSorry,
    has_native_decide: hasNativeDecide,
    has_custom_axiom: hasCustomAxiom,
    theorem_count: theoremMatches.length,
    theorems: theoremMatches.slice(0, 20),
    predicted_disallowed_axioms: detectedAxioms,
    error_count: errors.length,
    warning_count: findings.length - errors.length,
    findings,
    verification_mode: "browser_static_layer1_only",
    note: "Static browser-side ProofGate check only; full Lean 4 kernel replay requires running `lean --trust=0 -DwarningAsError=true` locally or in CI.",
    digest: fnvDigestHex(digestBasis),
  };
}

export function summarizeReceipt(r) {
  return {
    receipt_id: r.receipt_id,
    kind: r.kind,
    title: r.title,
    verdict: r.verdict,
    primary_code: r.primary_code,
    sorry_status: r.sorry_status,
    has_sorry: r.has_sorry,
    has_native_decide: r.has_native_decide,
    axioms: r.axioms,
    axiom_source: r.axiom_source,
    theorem_count: r.theorem_count,
    cov_bps: r.cov_bps,
    source_sha256: r.source_sha256,
    jcs_receipt_sha256: r.jcs_receipt_sha256,
    source_url: r.source_url,
  };
}

export function filterReceipts(data, params = {}) {
  const verdict = String(params.verdict || "ALL").toUpperCase();
  const kind = String(params.kind || "ALL").toLowerCase();
  const sorryFilter = String(params.sorry_status || "ALL").toUpperCase();
  const list = Array.isArray(data && data.receipts) ? data.receipts : [];
  return list.filter((r) => {
    if (verdict !== "ALL" && String(r.verdict).toUpperCase() !== verdict) return false;
    if (kind !== "all" && String(r.kind).toLowerCase() !== kind) return false;
    if (sorryFilter !== "ALL" && String(r.sorry_status).toUpperCase() !== sorryFilter) return false;
    return true;
  });
}

export function findReceipt(data, query) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) {
    return { ok: false, reason: "receipt_id is required.", field: "receipt_id" };
  }
  const list = Array.isArray(data && data.receipts) ? data.receipts : [];
  const exact = list.find((r) => r.receipt_id.toLowerCase() === q);
  if (exact) return { ok: true, receipt: exact };
  const byName = list.find(
    (r) =>
      r.title.toLowerCase().includes(q) ||
      r.module_path.toLowerCase().includes(q) ||
      (Array.isArray(r.sample_theorems) && r.sample_theorems.some((t) => t.toLowerCase() === q))
  );
  if (byName) return { ok: true, receipt: byName };
  return {
    ok: false,
    reason: `No receipt matched "${query}". Call list_proof_receipts to see valid receipt IDs.`,
    field: "receipt_id",
  };
}

export async function loadReceiptsData() {
  const response = await fetch(RECEIPTS_URL);
  if (!response.ok) {
    throw new Error(`Could not load receipts.json (HTTP ${response.status}).`);
  }
  return response.json();
}
