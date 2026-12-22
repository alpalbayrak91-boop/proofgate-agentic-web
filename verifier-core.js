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

// Extract Lean 4 theorem/lemma statements (header up to top-level `:=` or `where`).
export function extractTheoremStatements(source) {
  const stripped = stripLeanComments(source);
  const re = /(?:^|\n)[ \t]*(?:(?:private|protected|noncomputable)\s+)*(theorem|lemma)\s+([A-Za-z0-9_'.]+)/g;
  const statements = [];
  let match;
  while ((match = re.exec(stripped)) !== null) {
    const kind = match[1];
    const name = match[2];
    const declStart = match.index + (match[0].startsWith("\n") ? 1 : 0);
    let i = match.index + match[0].length;
    let paren = 0;
    let bracket = 0;
    let brace = 0;
    let inStr = false;
    let end = stripped.length;
    while (i < stripped.length) {
      const ch = stripped[i];
      if (inStr) {
        if (ch === "\\") {
          i += 2;
          continue;
        }
        if (ch === '"') inStr = false;
        i += 1;
        continue;
      }
      if (ch === '"') {
        inStr = true;
        i += 1;
        continue;
      }
      if (ch === "(") paren += 1;
      else if (ch === ")" && paren > 0) paren -= 1;
      else if (ch === "[") bracket += 1;
      else if (ch === "]" && bracket > 0) bracket -= 1;
      else if (ch === "{") brace += 1;
      else if (ch === "}" && brace > 0) brace -= 1;
      else if (paren === 0 && bracket === 0 && brace === 0) {
        if (ch === ":" && stripped[i + 1] === "=") {
          end = i;
          break;
        }
        if (ch === "w" && stripped.slice(i, i + 5) === "where" &&
            /\s/.test(stripped[i - 1] || " ") && /\s|$/.test(stripped[i + 5] || " ")) {
          end = i;
          break;
        }
      }
      i += 1;
    }
    const rawHeader = stripped.slice(declStart, end);
    const signature = rawHeader.replace(/\s+/g, " ").trim();
    statements.push({ kind, name, signature });
  }
  return statements;
}

function summarizeSignatureDiff(expected, submitted) {
  let idx = 0;
  const maxLen = Math.min(expected.length, submitted.length);
  while (idx < maxLen && expected[idx] === submitted[idx]) {
    idx += 1;
  }
  const start = Math.max(0, idx - 24);
  const expSlice = (start > 0 ? "…" : "") + expected.slice(start, idx + 36) + (idx + 36 < expected.length ? "…" : "");
  const subSlice = (start > 0 ? "…" : "") + submitted.slice(start, idx + 36) + (idx + 36 < submitted.length ? "…" : "");
  return `expected "${expSlice}" vs submitted "${subSlice}"`;
}

// Layer-2 deterministic SpecDiff comparison between an optional reference theorem spec
// and a candidate Lean 4 proof submission.
export function compareLeanSpecDiff(referenceSpec, candidateCode) {
  const refRaw = String(referenceSpec || "");
  if (!refRaw.trim()) {
    return { enabled: false, status: "DISABLED", ok: true, findings: [], comparisons: [] };
  }
  const refStmts = extractTheoremStatements(refRaw);
  const candStmts = extractTheoremStatements(candidateCode);
  if (refStmts.length === 0) {
    return {
      enabled: true,
      status: "NO_REF_THEOREM",
      ok: true,
      findings: [{
        rule_id: "PG-LEAN-SPECDIFF-WARN-001",
        severity: "warning",
        message: "Reference spec contains no `theorem` or `lemma` declaration to compare.",
      }],
      comparisons: [],
    };
  }
  const findings = [];
  const comparisons = [];
  let hasMutated = false;
  let hasMissing = false;
  for (const ref of refStmts) {
    const cand = candStmts.find((c) => c.name === ref.name);
    if (!cand) {
      hasMissing = true;
      findings.push({
        rule_id: "PG-LEAN-SPECDIFF-001",
        severity: "error",
        message: `Theorem \`${ref.name}\` from reference spec is missing or renamed in candidate submission.`,
      });
      comparisons.push({
        name: ref.name,
        status: "MISSING",
        expected: ref.signature,
        submitted: null,
        diff_summary: "Theorem missing or renamed",
      });
    } else if (cand.signature !== ref.signature) {
      hasMutated = true;
      const diffSummary = summarizeSignatureDiff(ref.signature, cand.signature);
      findings.push({
        rule_id: "PG-LEAN-SPECDIFF-002",
        severity: "error",
        message: `Theorem signature mutation in \`${ref.name}\`: ${diffSummary}`,
      });
      comparisons.push({
        name: ref.name,
        status: "MUTATED",
        expected: ref.signature,
        submitted: cand.signature,
        diff_summary: diffSummary,
      });
    } else {
      comparisons.push({
        name: ref.name,
        status: "MATCH",
        expected: ref.signature,
        submitted: cand.signature,
        diff_summary: "Exact canonical match",
      });
    }
  }
  const status = hasMutated ? "MUTATED" : (hasMissing ? "MISSING" : "MATCH");
  const errors = findings.filter((f) => f.severity === "error");
  return {
    enabled: true,
    status,
    ok: errors.length === 0,
    findings,
    comparisons,
  };
}

// Deterministic client-side ProofGate Layer-1 static + optional Layer-2 SpecDiff Lean 4 gate.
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

  const specDiff = compareLeanSpecDiff(refRaw, raw);
  if (specDiff.findings.length) {
    findings.push(...specDiff.findings);
  }

  const errors = findings.filter((f) => f.severity === "error");
  const verdict = errors.length === 0 ? "PASS" : "BLOCK";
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
  const digestBasis = canonicalJson(digestObj);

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
    spec_diff_status: specDiff.status,
    spec_diff: specDiff,
    error_count: errors.length,
    warning_count: findings.length - errors.length,
    findings,
    verification_mode: specDiff.enabled ? "browser_static_layer1_plus_specdiff" : "browser_static_layer1_only",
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
