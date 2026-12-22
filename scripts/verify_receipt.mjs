#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { canonicalJson } from "../verifier-core.js";

const HEX64_RE = /^[0-9a-fA-F]{64}$/;

function sha256(buf) {
  return createHash("sha256").update(buf).digest();
}

function usage() {
  return "Usage: node scripts/verify_receipt.mjs <receipt.json> [--root <expected_merkle_root_hex>] [--json]";
}

function parseArgs(argv) {
  let receiptPath = null;
  let rootArg = null;
  let json = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--json") {
      json = true;
    } else if (arg === "--root") {
      const val = argv[i + 1];
      if (!val || val.startsWith("--")) {
        throw new Error("Missing value for --root.");
      }
      rootArg = val;
      i += 1;
    } else if (arg.startsWith("--root=")) {
      rootArg = arg.slice("--root=".length);
      if (!rootArg) {
        throw new Error("Missing value for --root.");
      }
    } else if (arg.startsWith("-")) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      if (receiptPath !== null) {
        throw new Error(`Unexpected positional argument: ${arg}`);
      }
      receiptPath = arg;
    }
  }

  if (!receiptPath) {
    throw new Error("Missing required <receipt.json> argument.");
  }
  if (rootArg !== null && !HEX64_RE.test(rootArg)) {
    throw new Error("Invalid --root value: expected 64-character hex SHA-256 root.");
  }

  return { receiptPath, rootArg, json };
}

function verifyReceipt(receipt, cliRootArg) {
  if (!receipt || typeof receipt !== "object" || Array.isArray(receipt)) {
    throw new Error("Receipt must be a JSON object.");
  }
  if (typeof receipt.merkle_leaf_hash !== "string" || !HEX64_RE.test(receipt.merkle_leaf_hash)) {
    throw new Error("Missing or invalid required field: merkle_leaf_hash (expected 64-hex string).");
  }
  if (!Array.isArray(receipt.merkle_proof)) {
    throw new Error("Missing or invalid required field: merkle_proof (expected array).");
  }
  if (typeof receipt.merkle_root !== "string" || !HEX64_RE.test(receipt.merkle_root)) {
    throw new Error("Missing or invalid required field: merkle_root (expected 64-hex string).");
  }

  const leafObj = { ...receipt };
  delete leafObj.merkle_leaf_index;
  delete leafObj.merkle_leaf_hash;
  delete leafObj.merkle_proof;
  delete leafObj.merkle_root;

  const leafHash = sha256(
    Buffer.concat([Buffer.from([0x00]), Buffer.from(canonicalJson(leafObj), "utf8")])
  ).toString("hex");
  const leaf_hash_ok = leafHash === receipt.merkle_leaf_hash;

  let cur = Buffer.from(leafHash, "hex");
  for (let i = 0; i < receipt.merkle_proof.length; i += 1) {
    const step = receipt.merkle_proof[i];
    if (!step || typeof step !== "object") {
      throw new Error(`Invalid merkle_proof step at index ${i}: expected object.`);
    }
    const { position, hash } = step;
    if (position !== "left" && position !== "right") {
      throw new Error(`Invalid merkle_proof position at index ${i}: expected "left" or "right".`);
    }
    if (typeof hash !== "string" || !HEX64_RE.test(hash)) {
      throw new Error(`Invalid merkle_proof hash at index ${i}: expected 64-hex string.`);
    }
    const sib = Buffer.from(hash, "hex");
    cur = sha256(
      position === "right"
        ? Buffer.concat([Buffer.from([0x01]), cur, sib])
        : Buffer.concat([Buffer.from([0x01]), sib, cur])
    );
  }

  const computed_root = cur.toString("hex");
  const expected_root = cliRootArg || receipt.merkle_root;
  const merkle_root_ok = computed_root === receipt.merkle_root && computed_root === expected_root;
  const ok = leaf_hash_ok && merkle_root_ok;

  return {
    ok,
    receipt_id: receipt.receipt_id ?? null,
    verdict: receipt.verdict ?? null,
    axiom_source: receipt.axiom_source ?? null,
    axioms: Array.isArray(receipt.axioms) ? receipt.axioms : null,
    sorry_status: receipt.sorry_status ?? null,
    leaf_hash_ok,
    merkle_root_ok,
    computed_leaf_hash: leafHash,
    expected_leaf_hash: receipt.merkle_leaf_hash,
    computed_root,
    expected_root,
  };
}

function formatHuman(result) {
  const status = result.ok ? "PASS" : "FAIL";
  const axiomsText = Array.isArray(result.axioms) ? result.axioms.join(", ") : String(result.axioms);
  return [
    `${status} receipt=${result.receipt_id ?? "(unknown)"} verdict=${result.verdict ?? "(unknown)"} sorry_status=${result.sorry_status ?? "(unknown)"}`,
    `axiom_source: ${result.axiom_source ?? "(unknown)"}`,
    `axioms: [${axiomsText}]`,
    `leaf_hash_ok: ${result.leaf_hash_ok} (computed=${result.computed_leaf_hash} expected=${result.expected_leaf_hash})`,
    `merkle_root_ok: ${result.merkle_root_ok} (computed=${result.computed_root} expected=${result.expected_root})`,
  ].join("\n");
}

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`Error: ${err.message}`);
    console.error(usage());
    process.exit(1);
  }

  let receipt;
  try {
    const absPath = path.resolve(opts.receiptPath);
    const raw = readFileSync(absPath, "utf8");
    receipt = JSON.parse(raw);
  } catch (err) {
    console.error(`Error reading/parsing receipt: ${err.message}`);
    process.exit(1);
  }

  let result;
  try {
    result = verifyReceipt(receipt, opts.rootArg);
  } catch (err) {
    console.error(`Verification error: ${err.message}`);
    process.exit(1);
  }

  if (opts.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(formatHuman(result));
  }

  process.exit(result.ok ? 0 : 1);
}

main();
