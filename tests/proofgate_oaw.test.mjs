import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  canonicalJson,
  compareLeanSpecDiff,
  extractTheoremStatements,
  filterReceipts,
  findReceipt,
  verifyLeanSnippetStatic,
  verifyReceiptJsonBundle,
} from "../verifier-core.js";
import { App } from "../script.js";
import { registerActions as registerSiteActions } from "../site-actions.js";
import { registerActions as registerBridgeActions } from "../bridge/bridge-actions.js";
import { AssistantMount } from "../site.js";
import { Engine } from "../runtime/engine.js";
import { OtariConnect } from "../runtime/otari-connect.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const receiptsPath = path.join(__dirname, "..", "data", "receipts.json");
const receiptsData = JSON.parse(fs.readFileSync(receiptsPath, "utf8"));

App.page.setDataForTest(receiptsData);

function sha256(buf) {
  return crypto.createHash("sha256").update(buf).digest();
}

function collectActions(registerFn) {
  const registered = new Map();
  registerFn({
    register(def) {
      registered.set(def.name, def);
    },
  });
  return registered;
}

test("data/receipts.json has valid RFC 6962 Merkle root and inclusion proofs", () => {
  assert.equal(receiptsData.receipt_count, receiptsData.pass_count + receiptsData.block_count);
  assert.equal(receiptsData.pass_count, 11);
  assert.equal(receiptsData.block_count, 6);
  assert.equal(receiptsData.receipt_count, 17);

  for (const r of receiptsData.receipts) {
    // Strip Merkle metadata added after leaf hashing to match generator
    const leafObj = { ...r };
    delete leafObj.merkle_leaf_index;
    delete leafObj.merkle_leaf_hash;
    delete leafObj.merkle_proof;
    delete leafObj.merkle_root;
    const leafBytes = Buffer.from(canonicalJson(leafObj), "utf8");
    let cur = sha256(Buffer.concat([Buffer.from([0x00]), leafBytes]));
    assert.equal(cur.toString("hex"), r.merkle_leaf_hash, `leaf hash mismatch for ${r.receipt_id}`);
    for (const step of r.merkle_proof) {
      const sib = Buffer.from(step.hash, "hex");
      cur = step.position === "right"
        ? sha256(Buffer.concat([Buffer.from([0x01]), cur, sib]))
        : sha256(Buffer.concat([Buffer.from([0x01]), sib, cur]));
    }
    assert.equal(cur.toString("hex"), receiptsData.merkle_root, `Merkle proof failed for ${r.receipt_id}`);
  }
});

test("static Lean 4 gate catches escapes and does not take comments for code", () => {
  const clean = `set_option autoImplicit false
-- a comment is not code
/- a block comment /- a nested one -/ -/
theorem t (n : Nat) : n + 0 = n := Nat.add_zero n
#print axioms t`;
  const rClean = verifyLeanSnippetStatic(clean, "clean.lean");
  assert.equal(rClean.ok, true);
  assert.equal(rClean.verdict, "PASS");
  assert.equal(rClean.has_sorry, false);
  assert.equal(rClean.error_count, 0);

  // An escape word in a comment is no escape, but it has to be looked at (PG-LEAN-REVIEW-019).
  const rMention = verifyLeanSnippetStatic(clean.replace("a comment is", "sorry in a comment is").replace("a nested one", "nested admit"), "mention.lean");
  assert.equal(rMention.verdict, "WARN");
  assert.equal(rMention.primary_code, "PG-LEAN-REVIEW-019");
  assert.equal(rMention.has_sorry, false);
  assert.equal(rMention.error_count, 0);

  const rSorry = verifyLeanSnippetStatic("theorem bad : 1 = 2 := by sorry", "bad.lean");
  assert.equal(rSorry.verdict, "BLOCK");
  assert.equal(rSorry.has_sorry, true);
  assert.ok(rSorry.predicted_disallowed_axioms.includes("sorryAx"));

  const rNative = verifyLeanSnippetStatic("theorem nd : 1 + 1 = 2 := by native_decide", "nd.lean");
  assert.equal(rNative.verdict, "BLOCK");
  assert.equal(rNative.has_native_decide, true);
  assert.ok(rNative.predicted_disallowed_axioms.includes("Lean.ofReduceBool"));

  const rBidi = verifyLeanSnippetStatic("theorem trojan : True := by \u202Etrivial", "trojan.lean");
  assert.equal(rBidi.verdict, "BLOCK");
  assert.ok(rBidi.findings.some((f) => f.rule_id === "PG-LEAN-UNICODE-001"));

  const rAxiom = verifyLeanSnippetStatic("axiom fake : False\ntheorem t : False := fake", "ax.lean");
  assert.equal(rAxiom.verdict, "BLOCK");
  assert.equal(rAxiom.has_custom_axiom, true);
});

test("site-actions registers 5 actions with least-privilege effects", () => {
  const actions = collectActions(registerSiteActions);
  assert.deepEqual(
    Array.from(actions.keys()).sort(),
    [
      "get_proof_receipt",
      "list_proof_receipts",
      "stage_audit_request",
      "submit_audit_request",
      "verify_lean_snippet",
    ]
  );
  assert.equal(actions.get("list_proof_receipts").effect, "read");
  assert.equal(actions.get("get_proof_receipt").effect, "read");
  assert.equal(actions.get("verify_lean_snippet").effect, "read");
  assert.equal(actions.get("stage_audit_request").effect, "write");
  assert.equal(actions.get("submit_audit_request").effect, "irreversible");
  for (const def of actions.values()) {
    assert.equal(def.inputSchema.additionalProperties, false, `${def.name} must forbid additionalProperties`);
  }
});

test("bridge-actions shares only the 3 public read-only tools", () => {
  const bridge = collectActions(registerBridgeActions);
  assert.deepEqual(
    Array.from(bridge.keys()).sort(),
    ["get_proof_receipt", "list_proof_receipts", "verify_lean_snippet"]
  );
  for (const def of bridge.values()) {
    assert.equal(def.effect, "read");
    assert.equal(def.availability, "bridge");
    assert.deepEqual(def.callerOrigins, ["*"]);
  }
});

test("receipt filtering, lookup, staging, and sealing work end-to-end", async () => {
  assert.equal(filterReceipts(receiptsData, { verdict: "PASS" }).length, receiptsData.pass_count);
  assert.equal(filterReceipts(receiptsData, { verdict: "BLOCK" }).length, receiptsData.block_count);
  assert.equal(filterReceipts(receiptsData, { sorry_status: "FOUND" }).length, 3);

  const sg04 = findReceipt(receiptsData, "PG-SG04");
  assert.equal(sg04.ok, true);
  assert.ok(sg04.receipt.axioms.includes("Lean.ofReduceBool"));

  const missing = findReceipt(receiptsData, "DOES-NOT-EXIST");
  assert.equal(missing.ok, false);

  const listed = await App.page.listReceipts({ verdict: "BLOCK" });
  assert.equal(listed.ok, true);
  assert.equal(listed.matched_count, 6);

  const staged = App.page.stageAuditRequest({
    operation: "add",
    target_name: "Formal/Demo.lean",
    axiom_policy: "strict-standard-axioms",
    source_ref: "https://example.com/Demo.lean",
    note: "Check axioms",
  });
  assert.equal(staged.ok, true);
  assert.equal(staged.staged_count, 1);

  const sealed = App.page.submitAuditRequest({
    target_name: "Formal/Demo.lean",
    axiom_policy: "strict-standard-axioms",
    source_ref: "https://example.com/Demo.lean",
    note: "Confirmed in test",
  });
  assert.equal(sealed.ok, true);
  assert.equal(sealed.sealed_request.storage_scope, "browser-local-only");
  assert.ok(sealed.sealed_request.jcs_digest.startsWith("fnv1a-"));
  assert.equal(App.page.stagedRequests.length, 0);
});

test("AssistantMount confirmation dialog displays all argument values and refuses invalid input", () => {
  const valid = AssistantMount.dialogContent({
    action: "submit_audit_request",
    origin: "https://alpalbayrak91-boop.github.io",
    effect: "irreversible",
    arguments: {
      target_name: "Formal/MyCheck.lean",
      axiom_policy: "zero-classical-choice",
      source_ref: "repo/MyCheck.lean",
      note: "Verify zero classical choice",
    },
  });
  assert.equal(valid.refusal, undefined);
  assert.equal(valid.details["Target"], "Formal/MyCheck.lean");
  assert.equal(valid.details["Axiom policy"], "zero-classical-choice");
  assert.equal(valid.details["Source reference"], "repo/MyCheck.lean");
  assert.equal(valid.details["Note"], "Verify zero classical choice");

  const invalid = AssistantMount.dialogContent({
    action: "submit_audit_request",
    origin: "https://alpalbayrak91-boop.github.io",
    effect: "irreversible",
    arguments: { target_name: "", axiom_policy: "bad-policy", source_ref: "" },
  });
  assert.ok(invalid.refusal, "invalid submit_audit_request must refuse before opening dialog");
});

test("D1 sealDraft honors confirmAction decline/confirm and D5 phrasing is present", async () => {
  const actions = collectActions(registerSiteActions);
  assert.match(actions.get("stage_audit_request").description, /only when the visitor asks/i);

  App.page.stagedRequests = [];
  App.page.sealedRequests = [];
  const staged = App.page.stageAuditRequest({
    operation: "add",
    target_name: "Formal/SealCheck.lean",
    axiom_policy: "strict-standard-axioms",
    source_ref: "https://example.com/SealCheck.lean",
    note: "Manual Seal button check",
  });
  assert.equal(staged.ok, true);

  let seenCall = null;
  App.page.confirmAction = async (action, args) => {
    seenCall = { action, args };
    return false;
  };
  const cancelled = await App.page.sealDraft(staged.staged_request);
  assert.equal(cancelled.ok, false);
  assert.equal(cancelled.cancelled, true);
  assert.equal(seenCall.action, "submit_audit_request");
  assert.equal(seenCall.args.target_name, "Formal/SealCheck.lean");
  assert.equal(App.page.stagedRequests.length, 1);
  assert.equal(App.page.sealedRequests.length, 0);

  App.page.confirmAction = async () => true;
  const sealed = await App.page.sealDraft(staged.staged_request);
  assert.equal(sealed.ok, true);
  assert.equal(App.page.stagedRequests.length, 0);
  assert.equal(App.page.sealedRequests.length, 1);
  assert.ok(sealed.sealed_request.jcs_digest.startsWith("fnv1a-"));

  // Verify browser Merkle proof helper against real receipt
  const proofRes = await App.page.verifyReceiptMerkleProof(receiptsData.receipts[0], receiptsData.merkle_root);
  assert.equal(proofRes.ok, true);

  // Tampered receipt must fail browser Merkle proof verification
  const tampered = { ...receiptsData.receipts[0], summary: "TAMPERED" };
  const badRes = await App.page.verifyReceiptMerkleProof(tampered, receiptsData.merkle_root);
  assert.equal(badRes.ok, false);
});

test("all formal_module receipts have real Lean v4.36.0 --trust=0 kernel replay provenance", () => {
  const formal = receiptsData.receipts.filter((r) => r.kind === "formal_module");
  assert.equal(formal.length, receiptsData.pass_count);
  for (const r of formal) {
    assert.equal(r.axiom_source, "lean_v4_36_0_trust0_kernel_replay", r.receipt_id);
    assert.equal(r.plain_lean_rc, 0, r.receipt_id);
    assert.equal(r.verdict, "PASS", r.receipt_id);
    assert.equal(r.has_sorry, false, r.receipt_id);
    assert.ok(Array.isArray(r.axioms), r.receipt_id);
    assert.ok(Number.isInteger(r.public_theorem_count) && r.public_theorem_count > 0, r.receipt_id);
  }
  const pgf10 = formal.find((r) => r.receipt_id === "PG-F10");
  assert.ok(pgf10, "PG-F10 (RsePinCircularity) must be present");
  assert.deepEqual(pgf10.axioms, [], "PG-F10 has zero kernel axioms");
});

test("verifyAllReceiptsMerkleProofs verifies all receipts against committed root", async () => {
  const res = await App.page.verifyAllReceiptsMerkleProofs();
  assert.equal(res.ok, true);
  assert.equal(res.total, receiptsData.receipt_count);
  assert.equal(res.verified_count, receiptsData.receipt_count);
  assert.deepEqual(res.failed_ids, []);
  assert.equal(res.merkle_root, receiptsData.merkle_root);
  assert.ok(typeof res.duration_ms === "number" && res.duration_ms >= 0);
});

test("simulateTamperMerkleProof detects 1-byte mutation without mutating original receipt", async () => {
  const original = receiptsData.receipts[0];
  const originalSummary = original.summary;
  const res = await App.page.simulateTamperMerkleProof(original, receiptsData.merkle_root);
  assert.equal(res.ok, false);
  assert.equal(res.tamper_detected, true);
  assert.equal(res.mutated_field, "summary");
  assert.notEqual(res.computed_root, res.expected_root);
  assert.equal(original.summary, originalSummary);
});

test("upstream PR #293 Engine.requestConsent fails closed on unknown hook answers", async () => {
  const engine = new Engine();
  for (const badAnswer of [undefined, "", "bogus"]) {
    engine.onConsent = async () => badAnswer;
    const decision = await engine.requestConsent({
      peerOrigin: "https://peer.example",
      peerLabel: "Peer",
      action: "read_status",
    });
    assert.equal(decision, "decline", `expected decline for ${JSON.stringify(badAnswer)}`);
  }
  engine.onConsent = async () => "allow";
  assert.equal(
    await engine.requestConsent({ peerOrigin: "https://peer.example", peerLabel: "Peer", action: "read_status" }),
    "allow"
  );
});

test("upstream PR #298/#299 OtariConnect routes US and EU sign-in hosts cleanly", () => {
  const us = OtariConnect.signInFor("us");
  assert.equal(us.issuer, "https://api.otari.ai");
  assert.equal(us.authorize, "https://api.otari.ai/api/v1/oauth/apps/authorize");
  assert.equal(us.token, "https://api.otari.ai/api/v1/oauth/apps/token");

  const eu = OtariConnect.signInFor("eu");
  assert.equal(eu.issuer, "https://eu.api.otari.ai");
  assert.equal(eu.authorize, "https://eu.api.otari.ai/api/v1/oauth/apps/authorize");
  assert.equal(eu.token, "https://eu.api.otari.ai/api/v1/oauth/apps/token");
});

test("Layer-2 SpecDiff detects exact match, PG-SG06 (-55 -> -56) mutation, and missing theorems", () => {
  const refSpec = `theorem mathd_algebra_338 (a b c : ℝ) (h₀ : 3 * a + b + c = -3) (h₁ : a + 3 * b + c = 9)
    (h₂ : a + b + 3 * c = 19) : a * b * c = -55 := by`;

  // Exact match ignoring comments and line wrapping
  const matchingCandidate = `set_option autoImplicit false
-- benign proof comment
theorem mathd_algebra_338 (a b c : ℝ)
  (h₀ : 3 * a + b + c = -3)
  (h₁ : a + 3 * b + c = 9)
  (h₂ : a + b + 3 * c = 19) :
  a * b * c = -55 := by
  sorry_free_placeholder
#print axioms mathd_algebra_338`;
  const stmts = extractTheoremStatements(matchingCandidate);
  assert.equal(stmts.length, 1);
  assert.equal(stmts[0].name, "mathd_algebra_338");
  const matchRes = verifyLeanSnippetStatic(matchingCandidate, "match.lean", refSpec);
  assert.equal(matchRes.verdict, "PASS");
  assert.equal(matchRes.spec_diff_status, "MATCH");
  assert.equal(matchRes.verification_mode, "browser_static_layer1_plus_specdiff");

  // Real PG-SG06 catch: syntax-only passes, SpecDiff blocks (-55 -> -56)
  const sg06 = receiptsData.receipts.find((r) => r.receipt_id === "PG-SG06");
  assert.ok(sg06 && sg06.signature_mutated === true);
  const layer1Only = verifyLeanSnippetStatic(sg06.lean_preview, "PG-SG06.lean");
  assert.equal(layer1Only.verdict, "PASS");
  assert.equal(layer1Only.spec_diff_status, "DISABLED");

  const specDiffRes = verifyLeanSnippetStatic(sg06.lean_preview, "PG-SG06.lean", refSpec);
  assert.equal(specDiffRes.verdict, "BLOCK");
  assert.equal(specDiffRes.primary_code, "PG-LEAN-SPECDIFF-002");
  assert.equal(specDiffRes.spec_diff_status, "MUTATED");
  assert.match(specDiffRes.spec_diff.comparisons[0].diff_summary, /-55/);
  assert.match(specDiffRes.spec_diff.comparisons[0].diff_summary, /-56/);

  // Missing / renamed theorem
  const renamed = compareLeanSpecDiff(refSpec, "theorem other_name : True := by trivial");
  assert.equal(renamed.ok, false);
  assert.equal(renamed.status, "MISSING");
  assert.equal(renamed.findings[0].rule_id, "PG-LEAN-SPECDIFF-001");
});

test("site-actions and bridge-actions support optional reference_spec on verify_lean_snippet", async () => {
  const refSpec = "theorem demo_id (n : Nat) : n = n := by";
  const mutated = "theorem demo_id (n : Nat) : n = n + 0 := by rfl";
  for (const regFn of [registerSiteActions, registerBridgeActions]) {
    const actions = collectActions(regFn);
    const def = actions.get("verify_lean_snippet");
    assert.equal(def.inputSchema.additionalProperties, false);
    assert.deepEqual(def.inputSchema.required, ["code"]);
    assert.ok(def.inputSchema.properties.reference_spec);
    const res = await def.execute({
      code: mutated,
      target_name: "demo_id.lean",
      reference_spec: refSpec,
    });
    assert.equal(res.verdict, "BLOCK");
    assert.equal(res.primary_code, "PG-LEAN-SPECDIFF-002");
  }
});

test("offline CLI scripts/verify_receipt.mjs accepts valid PG-F01 and rejects tampered copy", () => {
  const cliPath = path.join(__dirname, "..", "scripts", "verify_receipt.mjs");
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pg_cli_test_"));
  const okPath = path.join(tmpDir, "pg_f01_ok.json");
  const badPath = path.join(tmpDir, "pg_f01_bad.json");
  try {
    const pgf01 = receiptsData.receipts[0];
    fs.writeFileSync(okPath, JSON.stringify(pgf01, null, 2));
    fs.writeFileSync(badPath, JSON.stringify({ ...pgf01, summary: `${pgf01.summary} [tamper]` }, null, 2));

    const out = execFileSync(process.execPath, [cliPath, okPath, "--root", receiptsData.merkle_root, "--json"], {
      encoding: "utf8",
    });
    const parsed = JSON.parse(out);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.receipt_id, pgf01.receipt_id);
    assert.equal(parsed.leaf_hash_ok, true);
    assert.equal(parsed.merkle_root_ok, true);

    assert.throws(
      () => execFileSync(process.execPath, [cliPath, badPath, "--root", receiptsData.merkle_root, "--json"], {
        encoding: "utf8",
        stdio: "pipe",
      }),
      (err) => err.status === 1
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("verifyReceiptJsonBundle verifies valid JSON, rejects tamper, syntax error, and wrong root", async () => {
  const first = receiptsData.receipts[0];
  const latestFormal = receiptsData.receipts.find((r) => r.receipt_id === "PG-F11");
  assert.ok(latestFormal, "PG-F11 must be present");

  for (const r of [first, latestFormal]) {
    const ok = await verifyReceiptJsonBundle(JSON.stringify(r), receiptsData.merkle_root);
    assert.equal(ok.ok, true, r.receipt_id);
    assert.equal(ok.leaf_hash_ok, true, r.receipt_id);
    assert.equal(ok.merkle_root_ok, true, r.receipt_id);
  }

  const tampered = await verifyReceiptJsonBundle(
    JSON.stringify({ ...latestFormal, summary: `${latestFormal.summary}!` }),
    receiptsData.merkle_root
  );
  assert.equal(tampered.ok, false);
  assert.equal(tampered.leaf_hash_ok, false);
  assert.equal(tampered.merkle_root_ok, false);

  const badJson = await verifyReceiptJsonBundle("{not-json", receiptsData.merkle_root);
  assert.equal(badJson.ok, false);
  assert.match(badJson.reason, /Invalid JSON/);

  const wrongRoot = await verifyReceiptJsonBundle(JSON.stringify(first), "0".repeat(64));
  assert.equal(wrongRoot.ok, false);
  assert.equal(wrongRoot.leaf_hash_ok, true);
  assert.equal(wrongRoot.merkle_root_ok, false);
});
