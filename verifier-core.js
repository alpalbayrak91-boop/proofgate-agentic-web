// Shared pure, DOM-free ProofGate Lean 4 receipt & static verification logic.
// Used by both script.js (page UI & local agent actions) and bridge/bridge-actions.js
// (cross-site read-only bridge frame, which has no page DOM).

import { compareLeanSpecDiff, extractTheoremStatements, scanLeanPatterns } from "./lean-patterns.js";
import { stripLeanComments } from "./lean-lexer.js";

export { compareLeanSpecDiff, extractTheoremStatements, stripLeanComments };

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

function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToHex(bytes) {
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function isHex64(value) {
  return typeof value === "string" && /^[0-9a-f]{64}$/i.test(value);
}

// Verify a downloaded or pasted ProofGate receipt JSON (JCS leaf hash + RFC 6962 proof)
// entirely in WebCrypto SHA-256 (DOM-free; works in browsers and Node 22+).
export async function verifyReceiptJsonBundle(rawJsonText, expectedRoot = "") {
  if (!globalThis.crypto || !globalThis.crypto.subtle) {
    return { ok: false, reason: "WebCrypto SHA-256 is unavailable in this runtime." };
  }
  let receipt;
  try {
    receipt = JSON.parse(String(rawJsonText || ""));
  } catch (err) {
    return { ok: false, reason: `Invalid JSON: ${err && err.message ? err.message : err}` };
  }
  if (!receipt || typeof receipt !== "object" || Array.isArray(receipt)) {
    return { ok: false, reason: "Receipt JSON must be a single JSON object." };
  }
  if (!isHex64(receipt.merkle_leaf_hash)) {
    return { ok: false, reason: "Missing or invalid merkle_leaf_hash (expected 64 lowercase hex chars)." };
  }
  if (!isHex64(receipt.merkle_root)) {
    return { ok: false, reason: "Missing or invalid merkle_root (expected 64 lowercase hex chars)." };
  }
  if (!Array.isArray(receipt.merkle_proof)) {
    return { ok: false, reason: "Missing or invalid merkle_proof array." };
  }
  if (expectedRoot && !isHex64(expectedRoot)) {
    return { ok: false, reason: "Invalid expectedRoot (expected 64 hex chars)." };
  }
  for (let i = 0; i < receipt.merkle_proof.length; i += 1) {
    const step = receipt.merkle_proof[i];
    if (!step || (step.position !== "left" && step.position !== "right") || !isHex64(step.hash)) {
      return { ok: false, reason: `Invalid merkle_proof step at index ${i}.` };
    }
  }

  const leafObj = { ...receipt };
  delete leafObj.merkle_leaf_index;
  delete leafObj.merkle_leaf_hash;
  delete leafObj.merkle_proof;
  delete leafObj.merkle_root;

  const enc = new TextEncoder().encode(canonicalJson(leafObj));
  const leafBuf = new Uint8Array(1 + enc.length);
  leafBuf[0] = 0x00;
  leafBuf.set(enc, 1);
  let cur = new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", leafBuf));
  const computedLeafHash = bytesToHex(cur);
  const expectedLeafHash = receipt.merkle_leaf_hash.toLowerCase();
  const leafHashOk = computedLeafHash === expectedLeafHash;

  for (const step of receipt.merkle_proof) {
    const sib = hexToBytes(step.hash.toLowerCase());
    const node = new Uint8Array(1 + cur.length + sib.length);
    node[0] = 0x01;
    if (step.position === "right") {
      node.set(cur, 1);
      node.set(sib, 1 + cur.length);
    } else {
      node.set(sib, 1);
      node.set(cur, 1 + sib.length);
    }
    cur = new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", node));
  }

  const computedRoot = bytesToHex(cur);
  const receiptRoot = receipt.merkle_root.toLowerCase();
  const targetRoot = expectedRoot ? expectedRoot.toLowerCase() : receiptRoot;
  const merkleRootOk = computedRoot === receiptRoot && computedRoot === targetRoot;

  return {
    ok: leafHashOk && merkleRootOk,
    receipt_id: typeof receipt.receipt_id === "string" ? receipt.receipt_id : "(unknown)",
    verdict: typeof receipt.verdict === "string" ? receipt.verdict : "(unknown)",
    axiom_source: typeof receipt.axiom_source === "string" ? receipt.axiom_source : "",
    axioms: Array.isArray(receipt.axioms) ? receipt.axioms : [],
    sorry_status: typeof receipt.sorry_status === "string" ? receipt.sorry_status : "",
    leaf_hash_ok: leafHashOk,
    merkle_root_ok: merkleRootOk,
    computed_leaf_hash: computedLeafHash,
    expected_leaf_hash: expectedLeafHash,
    computed_root: computedRoot,
    expected_root: targetRoot,
  };
}

const HIDDEN_CHARACTER_RE = /[\u00AD\u061C\u202A-\u202E\u2060-\u2064\u2066-\u2069\u200B-\u200F\uFEFF\u{E0000}-\u{E007F}]/u;

// A zero-width joiner between two pictographs only builds a composed emoji (👨‍💻); it hides nothing.
const EMOJI_JOINER_RE = /(?<=\p{Extended_Pictographic}[\uFE0F\u{1F3FB}-\u{1F3FF}]*)\u200D(?=\p{Extended_Pictographic})/gu;

// Reported with every static-gate result. The gate looks for known patterns; it never runs Lean.
export const GATE_LIMITS = "Pattern scan, not a proof checker; run Lean + #print axioms.";
export const VERDICT_TEXT = {
  "CLEAN-PATTERNS": "No known cheat pattern found — not verified by Lean",
  WARN: "Needs human reading — not verified by Lean",
  BLOCK: "Known cheat pattern found",
};

// Deterministic client-side ProofGate Layer-1 pattern scan + optional Layer-2 SpecDiff Lean 4 gate.
//
// `pattern_verdict` is BLOCK, WARN or CLEAN-PATTERNS. `verdict` is the older field that agents and
// partner sites already read: BLOCK, WARN, or PASS for CLEAN-PATTERNS. PASS never means "proved".
export function verifyLeanSnippetStatic(code, targetName = "snippet.lean", referenceSpec = "") {
  const raw = String(code || "");
  const refRaw = String(referenceSpec || "");
  const name = String(targetName || "snippet.lean").trim() || "snippet.lean";
  if (!raw.trim()) {
    return { ok: false, reason: "code is required and cannot be empty.", field: "code" };
  }
  if (raw.length > 50000) {
    return { ok: false, reason: "code exceeds the 50,000-character static browser limit.", field: "code" };
  }
  if (refRaw.length > 50000) {
    return { ok: false, reason: "reference_spec exceeds the 50,000-character static browser limit.", field: "reference_spec" };
  }

  const { findings, facts, theorems } = scanLeanPatterns(raw);
  if (HIDDEN_CHARACTER_RE.test(raw.replace(/^\uFEFF/, "").replace(EMOJI_JOINER_RE, ""))) {
    findings.unshift({
      rule_id: "PG-LEAN-UNICODE-001",
      severity: "error",
      message: "Contains invisible BiDi override, zero-width, or Unicode Tag characters (Trojan Source risk).",
    });
  }
  const specDiff = compareLeanSpecDiff(refRaw, raw);
  findings.push(...specDiff.findings);

  const errors = findings.filter((f) => f.severity === "error");
  const reviews = findings.filter((f) => f.severity === "review");
  const patternVerdict = errors.length ? "BLOCK" : reviews.length ? "WARN" : "CLEAN-PATTERNS";
  const verdict = patternVerdict === "CLEAN-PATTERNS" ? "PASS" : patternVerdict;
  const digestObj = {
    target_name: name,
    verdict,
    rule_ids: findings.map((f) => f.rule_id),
    code_length: raw.length,
    code_snippet_head: raw.slice(0, 128),
  };
  if (specDiff.enabled) {
    digestObj.spec_diff_status = specDiff.status;
  }

  return {
    ok: true,
    target_name: name,
    verdict,
    pattern_verdict: patternVerdict,
    verdict_text: VERDICT_TEXT[patternVerdict],
    limits: GATE_LIMITS,
    verified_by_lean: false,
    primary_code: errors.length ? errors[0].rule_id : reviews.length ? reviews[0].rule_id : "STATIC_PASS",
    sorry_status: facts.sorry ? "FOUND" : "CLEAN",
    has_sorry: facts.sorry,
    has_native_decide: facts.native,
    has_custom_axiom: facts.customAxiom,
    theorem_count: theorems.length,
    theorems: theorems.slice(0, 20),
    predicted_disallowed_axioms: facts.disallowed,
    spec_diff_status: specDiff.status,
    spec_diff: specDiff,
    error_count: errors.length,
    review_count: reviews.length,
    warning_count: findings.length - errors.length,
    findings,
    verification_mode: specDiff.enabled ? "browser_static_layer1_plus_specdiff" : "browser_static_layer1_only",
    note: "Static browser-side ProofGate check only; full Lean 4 kernel replay requires running `lean --trust=0 -DwarningAsError=true` locally or in CI.",
    digest: fnvDigestHex(canonicalJson(digestObj)),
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
