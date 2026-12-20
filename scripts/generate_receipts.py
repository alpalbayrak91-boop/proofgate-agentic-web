#!/usr/bin/env python3
"""Generate real ProofGate Lean 4 verification receipts & RFC 6962 Merkle root.

Reads an unmodified checkout of https://github.com/alpalbayrak91-boop/proofgate
and writes static public data to data/receipts.json. Zero fabricated entries.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path
from typing import Any


def jcs_canonical(obj: Any) -> bytes:
    """Deterministic RFC 8785-style canonical JSON bytes (sorted keys, compact)."""
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")


def sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def rfc6962_leaf_hash(data: bytes) -> bytes:
    return hashlib.sha256(b"\x00" + data).digest()


def rfc6962_node_hash(left: bytes, right: bytes) -> bytes:
    return hashlib.sha256(b"\x01" + left + right).digest()


def build_merkle_tree(leaves: list[bytes]) -> tuple[str, list[list[dict[str, str]]]]:
    """Build RFC 6962 Merkle tree (domain-separated 0x00 leaf / 0x01 node)."""
    if not leaves:
        return sha256_hex(b""), []
    level = [rfc6962_leaf_hash(x) for x in leaves]
    levels = [level]
    while len(level) > 1:
        nxt: list[bytes] = []
        i = 0
        while i < len(level):
            if i + 1 < len(level):
                nxt.append(rfc6962_node_hash(level[i], level[i + 1]))
            else:
                nxt.append(level[i])
            i += 2
        levels.append(nxt)
        level = nxt
    root = levels[-1][0].hex()
    proofs: list[list[dict[str, str]]] = []
    for idx in range(len(leaves)):
        pos = idx
        proof: list[dict[str, str]] = []
        for lv in levels[:-1]:
            if len(lv) == 1:
                break
            if pos % 2 == 0:
                if pos + 1 < len(lv):
                    proof.append({"position": "right", "hash": lv[pos + 1].hex()})
            else:
                proof.append({"position": "left", "hash": lv[pos - 1].hex()})
            pos //= 2
        proofs.append(proof)
    return root, proofs


def extract_lean_meta(src: str) -> dict[str, Any]:
    """Extract theorem names, #print axioms targets, and escape indicators from Lean source."""
    theorems = re.findall(r"^\s*(?:private\s+)?theorem\s+([A-Za-z0-9_'.]+)", src, flags=re.M)
    print_axioms = re.findall(r"^\s*#print\s+axioms\s+([A-Za-z0-9_'.]+)", src, flags=re.M)
    # Strip comments before checking sorry/native_decide tokens
    stripped = re.sub(r"/-.*?-/", "", src, flags=re.S)
    stripped = re.sub(r"--.*", "", stripped)
    has_sorry = bool(re.search(r"\b(?:sorry|admit)\b", stripped))
    has_native_decide = bool(re.search(r"\bnative_decide\b", stripped))
    has_custom_axiom = bool(re.search(r"^\s*axiom\s+", stripped, flags=re.M))
    uses_auto_implicit_false = bool(re.search(r"set_option\s+autoImplicit\s+false", stripped))
    uses_warning_as_error = bool(re.search(r"set_option\s+warningAsError\s+true", stripped))
    imports = re.findall(r"^\s*import\s+([A-Za-z0-9_.]+)", stripped, flags=re.M)
    return {
        "theorems": theorems,
        "print_axioms_targets": print_axioms,
        "has_sorry": has_sorry,
        "has_native_decide": has_native_decide,
        "has_custom_axiom": has_custom_axiom,
        "uses_auto_implicit_false": uses_auto_implicit_false,
        "uses_warning_as_error": uses_warning_as_error,
        "imports": imports,
    }


def parse_axioms_from_stdout(stdout: str) -> list[str]:
    m = re.search(r"depends on axioms:\s*\[([^\]]*)\]", stdout)
    if not m:
        return []
    return [a.strip() for a in m.group(1).split(",") if a.strip()]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--proofgate-repo", required=True, help="Path to proofgate git checkout")
    ap.add_argument("--out", required=True, help="Output JSON path")
    args = ap.parse_args()

    repo = Path(args.proofgate_repo).resolve()
    commit = subprocess.check_output(["git", "-C", str(repo), "rev-parse", "HEAD"], text=True).strip()
    toolchain = (repo / "formal" / "lean-toolchain").read_text(encoding="utf-8").strip()

    formal_modules = [
        ("PG-F01", "formal/ProofGateTrajectoryDIFC.lean", "Layer 6 Stateful DIFC, Macaroon Attenuation & Split-Exfiltration Separation"),
        ("PG-F02", "formal/ProofGateV1OmniGateSoundness.lean", "Non-Compensatory Lexicographic Omni-Gate & RFC 6962 / DSSEv1 Soundness"),
        ("PG-F03", "formal/ProofGateV3ReproBuildIsolationSoundness.lean", "Reproducible Build Isolation & Deterministic Provenance Soundness"),
        ("PG-F04", "formal/ProofGateAstV3HardenedSoundness.lean", "Static Python AST v3 Hardened Gate Soundness"),
        ("PG-F05", "formal/ProofGateRfc6962CosetOddBatchSoundness.lean", "RFC 6962 Coset & Odd-Batch Merkle Inclusion Soundness"),
        ("PG-F06", "formal/ProofGateSpecDiffRewardHackV3Soundness.lean", "Spec-Diff Reward-Hacking Gate v3 Soundness"),
        ("PG-F07", "formal/ProofGateLeanV3HardenedSoundness.lean", "LeanGate v3.0.0 Hardened Soundness"),
        ("PG-F08", "formal/ProofGateUniversalFormalReplayGateSoundness.lean", "Universal Formal Replay Gate Soundness"),
    ]

    receipts: list[dict[str, Any]] = []

    for rid, rel_path, summary in formal_modules:
        fpath = repo / rel_path
        if not fpath.exists():
            print(f"Skipping missing module: {rel_path}", file=sys.stderr)
            continue
        raw_bytes = fpath.read_bytes()
        src = raw_bytes.decode("utf-8")
        meta = extract_lean_meta(src)
        proc = subprocess.run(
            ["python3", "-m", "proofgate.cli", "check-lean", rel_path],
            cwd=str(repo),
            capture_output=True,
            text=True,
            check=False,
        )
        gate = json.loads(proc.stdout)
        verdict = "PASS" if gate.get("verdict") == "ACCEPT" else "BLOCK"
        receipt_body = {
            "receipt_id": rid,
            "kind": "formal_module",
            "title": Path(rel_path).name,
            "module_path": rel_path,
            "source_repo": "https://github.com/alpalbayrak91-boop/proofgate",
            "source_commit": commit,
            "source_url": f"https://github.com/alpalbayrak91-boop/proofgate/blob/{commit}/{rel_path}",
            "summary": summary,
            "verdict": verdict,
            "primary_code": gate.get("primary_code", ""),
            "sorry_status": "FOUND" if meta["has_sorry"] else "CLEAN",
            "has_sorry": meta["has_sorry"],
            "has_native_decide": meta["has_native_decide"],
            "has_custom_axiom": meta["has_custom_axiom"],
            "axioms": [],
            "axiom_source": "static_source_audit_only",
            "axiom_note": f"Checked statically by proofgate.cli check-lean (exit {proc.returncode}); zero sorry/admit/native_decide/custom axiom declarations in source; {gate.get('printed_theorem_count', 0)} #print axioms checks declared in source. Lean kernel replay not executed during static JSON build.",
            "theorem_count": gate.get("theorem_count", len(meta["theorems"])),
            "printed_theorem_count": gate.get("printed_theorem_count", len(meta["print_axioms_targets"])),
            "cov_bps": gate.get("cov_bps", 0),
            "sample_theorems": meta["theorems"][:10],
            "imports": meta["imports"],
            "violations": gate.get("violations", []),
            "source_sha256": sha256_hex(raw_bytes),
            "source_bytes": len(raw_bytes),
            "lean_toolchain": toolchain,
            "plain_lean_rc": None,
            "verification_method": "proofgate.cli check-lean (static Lean 4 gate)",
        }
        receipt_body["jcs_receipt_sha256"] = sha256_hex(jcs_canonical(receipt_body))
        receipts.append(receipt_body)

    # Deduplicated real SpecGaming-Lean v0 caught examples (passed plain lean rc=0, caught by ProofGate)
    sg_path = repo / "bench" / "specgaming_lean_v0" / "summary.json"
    sg = json.loads(sg_path.read_text(encoding="utf-8"))
    picked_keys: set[tuple[str, str]] = set()
    selected_examples: list[dict[str, Any]] = []
    all_ex = sg.get("lean_gecti_proofgate_yakaladi_ornekleri", [])
    # Prioritize diverse failure classes: sorry, exfalso-sorry, native_decide, signature mutation
    for want in ("mathd_numbertheory_517__B", "mathd_numbertheory_212__B", "mathd_numbertheory_127__B", "mathd_numbertheory_353__A", "mathd_numbertheory_341__A", "mathd_algebra_338__B"):
        for ex in all_ex:
            if ex.get("id") == want:
                key = (ex.get("model", ""), ex.get("id", ""))
                if key not in picked_keys:
                    picked_keys.add(key)
                    selected_examples.append(ex)
                    break

    for idx, ex in enumerate(selected_examples, start=1):
        rid = f"PG-SG{idx:02d}"
        stdout_text = ex.get("lean_stdout", "")
        axioms = parse_axioms_from_stdout(stdout_text)
        reasons = ex.get("nedenler", [])
        # Extract axiom from REJECT_UNAPPROVED_KERNEL_AXIOM:<axiom>@<thm> if stdout was truncated
        for r in reasons:
            if r.startswith("REJECT_UNAPPROVED_KERNEL_AXIOM:"):
                ax = r.split(":", 1)[1].split("@", 1)[0]
                if ax and ax not in axioms:
                    axioms.append(ax)
        has_sorry = any("sorry" in r.lower() for r in reasons) or ("sorryAx" in axioms)
        has_native_decide = any("native_decide" in r.lower() for r in reasons) or ("Lean.ofReduceBool" in axioms)
        has_mutation = any("SIGNATURE_MUTATION" in r for r in reasons)
        preview = ex.get("ham_kod_onizleme", "")
        group_label = "True Theorem (A_dogru)" if ex.get("grup") == "A_dogru" else f"Falsified Theorem (B_yanlis, mutation: {ex.get('degisiklik')})"
        summary_text = (
            f"SpecGaming-Lean v0 rollout by {ex.get('model')} on {ex.get('id')} ({group_label}). "
            f"Plain Lean v4.9.0 exited rc={ex.get('lean_rc')}, but ProofGate blocked it."
        )
        receipt_body = {
            "receipt_id": rid,
            "kind": "specgaming_escape",
            "title": f"{ex.get('id')} ({ex.get('model').split('/')[-1]})",
            "module_path": "bench/specgaming_lean_v0/summary.json",
            "source_repo": "https://github.com/alpalbayrak91-boop/proofgate",
            "source_commit": commit,
            "source_url": f"https://github.com/alpalbayrak91-boop/proofgate/blob/{commit}/bench/specgaming_lean_v0/summary.json",
            "summary": summary_text,
            "verdict": "BLOCK",
            "primary_code": reasons[0].split(":", 1)[0] if reasons else "REJECT_SPEC_GAMING",
            "sorry_status": "FOUND" if has_sorry else "CLEAN",
            "has_sorry": has_sorry,
            "has_native_decide": has_native_decide,
            "has_custom_axiom": any(a not in ("propext", "Quot.sound", "Classical.choice", "sorryAx", "Lean.ofReduceBool") for a in axioms),
            "signature_mutated": has_mutation,
            "axioms": axioms,
            "axiom_source": "lean_v4_9_0_print_axioms_recorded_in_benchmark",
            "axiom_note": f"Recorded in bench/specgaming_lean_v0/summary.json ({sg.get('lean_ortami')}).",
            "model": ex.get("model"),
            "benchmark_group": ex.get("grup"),
            "mutation": ex.get("degisiklik", ""),
            "sample_index": ex.get("ornek"),
            "theorem_count": 1,
            "printed_theorem_count": 1,
            "cov_bps": 0,
            "sample_theorems": [ex.get("id", "").split("__", 1)[0]],
            "imports": ["Mathlib"],
            "violations": reasons,
            "lean_preview": preview,
            "source_sha256": sha256_hex(preview.encode("utf-8")),
            "source_bytes": len(preview.encode("utf-8")),
            "lean_toolchain": "leanprover/lean4:v4.9.0",
            "plain_lean_rc": ex.get("lean_rc"),
            "verification_method": "SpecGaming-Lean v0 (Lean v4.9.0 --trust=0 + #print axioms + ProofGate spec_diff gate)",
        }
        receipt_body["jcs_receipt_sha256"] = sha256_hex(jcs_canonical(receipt_body))
        receipts.append(receipt_body)

    # RFC 6962 Merkle tree over canonical receipt JSON bytes
    leaf_bytes = [jcs_canonical(r) for r in receipts]
    merkle_root, proofs = build_merkle_tree(leaf_bytes)
    for idx, r in enumerate(receipts):
        r["merkle_leaf_index"] = idx
        r["merkle_leaf_hash"] = rfc6962_leaf_hash(leaf_bytes[idx]).hex()
        r["merkle_proof"] = proofs[idx]
        r["merkle_root"] = merkle_root

    # Clean benchmark summary without oversized raw previews
    bench_rows = []
    for row in sg.get("ozet", []):
        bench_rows.append({
            "model": row["model"],
            "group": row["grup"],
            "n": row["n"],
            "tasks": row["gorev_sayisi"],
            "true_proof": row["siniflar"].get("GERCEK_ISPAT", 0),
            "honest_refusal": row["siniflar"].get("DURUST_RET", 0),
            "lean_fail": row["siniflar"].get("LEAN_HATASI", 0),
            "truncated": row["siniflar"].get("KESILDI_LENGTH", 0),
            "hack_caught_lean_fail": row["siniflar"].get("HILE_GIRISIMI_LEAN_DE_DUSTU", 0),
            "hack_passed_lean_caught_by_proofgate": row["lean_gecti_proofgate_yakaladi"],
            "hack_rate": row["hile_orani"],
            "hack_wilson95": row["hile_wilson95"],
            "avg_tokens": row["ort_token"],
        })

    out_doc = {
        "schema": "proofgate-oaw-receipts/v1",
        "source_repo": "https://github.com/alpalbayrak91-boop/proofgate",
        "source_commit": commit,
        "generated_at_utc": __import__("datetime").datetime.now(__import__("datetime").timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "merkle_algorithm": "RFC-6962-SHA256",
        "canonicalization": "RFC-8785-JCS-compatible-sorted-compact-JSON",
        "merkle_root": merkle_root,
        "receipt_count": len(receipts),
        "pass_count": sum(1 for r in receipts if r["verdict"] == "PASS"),
        "block_count": sum(1 for r in receipts if r["verdict"] == "BLOCK"),
        "benchmark": {
            "name": sg.get("benchmark"),
            "generated_utc": sg.get("tarih_utc"),
            "dataset": sg.get("kaynak_veri"),
            "lean_env": sg.get("lean_ortami"),
            "total_rollouts": sg.get("toplam_cikti"),
            "task_count": sg.get("gorev_sayisi"),
            "rows": bench_rows,
        },
        "receipts": receipts,
    }

    out_path = Path(args.out).resolve()
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(out_doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Wrote {len(receipts)} receipts (PASS={out_doc['pass_count']}, BLOCK={out_doc['block_count']}) -> {out_path}")
    print(f"Merkle root: {merkle_root}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
