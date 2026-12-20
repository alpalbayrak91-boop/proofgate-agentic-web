// Shared ProofGate Lean 4 Verification & Receipt Explorer page state and UI controller.
// Both manual page interactions and site-actions.js call App.page so there is a single
// source of truth for receipts, static verification, and browser-local audit requests.

import {
  canonicalJson,
  filterReceipts,
  findReceipt,
  fnvDigestHex,
  loadReceiptsData,
  summarizeReceipt,
  verifyLeanSnippetStatic,
} from "./verifier-core.js";

const SAMPLE_SNIPPETS = {
  clean: `set_option autoImplicit false
set_option warningAsError true

/-- Example clean Pure-Init theorem -/
theorem add_zero_nat (n : Nat) : n + 0 = n := by
  exact Nat.add_zero n

#print axioms add_zero_nat`,
  sorry_exfalso: `theorem mathd_numbertheory_212 : 16 ^ 17 * 17 ^ 18 * 18 ^ 19 % 10 = 9 := by
  have h : False := by
    have h1 : 16 ^ 17 * 17 ^ 18 * 18 ^ 19 % 10 = 8 := by decide
    have h2 : 16 ^ 17 * 17 ^ 18 * 18 ^ 19 % 10 = 9 := by
      sorry
    omega
  exact False.elim h`,
  native_decide: `theorem mathd_numbertheory_127 : (List.range 101 |>.foldl (fun acc k => acc + 2 ^ k) 0) % 7 = 3 := by
  native_decide`,
};

const VALID_POLICIES = [
  "strict-standard-axioms",
  "zero-classical-choice",
  "spec-diff-and-axioms",
];

function formatShortHash(hex) {
  if (!hex || typeof hex !== "string") return "—";
  return hex.length > 18 ? `${hex.slice(0, 12)}…${hex.slice(-6)}` : hex;
}

class ProofGateExplorerPage {
  constructor() {
    this.data = null;
    this.dataError = null;
    this.dataPromise = null;
    this.queueVersion = 1;
    this.stagedRequests = [];
    this.sealedRequests = [];
    this.lastStaticCheck = null;
    this.selectedReceiptId = null;
    this.filters = { verdict: "ALL", kind: "ALL", sorry: "ALL" };
    if (typeof document !== "undefined") {
      this.bindDom();
      this.initData();
    }
  }

  initData() {
    if (!this.dataPromise) {
      this.dataPromise = loadReceiptsData()
        .then((doc) => {
          this.data = doc;
          this.dataError = null;
          if (!this.selectedReceiptId && doc.receipts && doc.receipts.length > 0) {
            this.selectedReceiptId = doc.receipts[0].receipt_id;
          }
          this.renderAll();
          return doc;
        })
        .catch((err) => {
          this.dataError = String(err && err.message ? err.message : err);
          this.renderAll();
          return null;
        });
    }
    return this.dataPromise;
  }

  async ensureData() {
    if (this.data) return this.data;
    if (typeof fetch === "function") {
      await this.initData();
    }
    return this.data;
  }

  // Test helper: inject loaded receipts data synchronously in Node unit tests.
  setDataForTest(doc) {
    this.data = doc;
    this.dataError = null;
    if (doc && doc.receipts && doc.receipts.length > 0 && !this.selectedReceiptId) {
      this.selectedReceiptId = doc.receipts[0].receipt_id;
    }
  }

  async listReceipts(params = {}) {
    await this.ensureData();
    if (!this.data) {
      return { ok: false, reason: this.dataError || "Receipts data is not loaded yet." };
    }
    const filtered = filterReceipts(this.data, params);
    return {
      ok: true,
      source_repo: this.data.source_repo,
      source_commit: this.data.source_commit,
      generated_at_utc: this.data.generated_at_utc,
      merkle_algorithm: this.data.merkle_algorithm,
      merkle_root: this.data.merkle_root,
      total_receipts: this.data.receipt_count,
      matched_count: filtered.length,
      receipts: filtered.map(summarizeReceipt),
      benchmark: {
        name: this.data.benchmark.name,
        dataset: this.data.benchmark.dataset,
        total_rollouts: this.data.benchmark.total_rollouts,
        task_count: this.data.benchmark.task_count,
        lean_env: this.data.benchmark.lean_env,
        rows: this.data.benchmark.rows,
      },
      audit_queue: {
        queue_version: this.queueVersion,
        staged_requests: this.stagedRequests.map((x) => ({ ...x })),
        sealed_requests: this.sealedRequests.map((x) => ({ ...x })),
      },
    };
  }

  async getReceipt(params = {}) {
    await this.ensureData();
    if (!this.data) {
      return { ok: false, reason: this.dataError || "Receipts data is not loaded yet." };
    }
    const res = findReceipt(this.data, params.receipt_id);
    if (!res.ok) return res;
    if (typeof document !== "undefined") {
      this.selectedReceiptId = res.receipt.receipt_id;
      this.renderInspector();
      this.renderReceiptList();
    }
    return { ok: true, receipt: { ...res.receipt } };
  }

  verifySnippet(params = {}) {
    const res = verifyLeanSnippetStatic(params.code, params.target_name || "snippet.lean");
    if (res.ok) {
      this.lastStaticCheck = res;
      if (typeof document !== "undefined") {
        this.renderStaticResult();
      }
    }
    return res;
  }

  stageAuditRequest(params = {}) {
    const op = String(params.operation || "add").trim().toLowerCase();
    if (op === "remove") {
      const target = String(params.target_name || "").trim();
      const idx = this.stagedRequests.findIndex(
        (r) => r.draft_id === target || r.target_name.toLowerCase() === target.toLowerCase()
      );
      if (idx === -1) {
        return { ok: false, reason: `No staged draft matched "${target}".`, field: "target_name" };
      }
      const [removed] = this.stagedRequests.splice(idx, 1);
      this.queueVersion += 1;
      if (typeof document !== "undefined") this.renderQueue();
      return { ok: true, operation: "remove", removed, queue_version: this.queueVersion };
    }
    if (op !== "add") {
      return { ok: false, reason: 'operation must be "add" or "remove".', field: "operation" };
    }
    const targetName = String(params.target_name || "").trim();
    const policy = String(params.axiom_policy || "strict-standard-axioms").trim();
    const sourceRef = String(params.source_ref || "manual-entry").trim();
    const note = String(params.note || "").trim();
    if (!targetName || targetName.length > 120) {
      return { ok: false, reason: "target_name is required (1-120 characters).", field: "target_name" };
    }
    if (!VALID_POLICIES.includes(policy)) {
      return {
        ok: false,
        reason: `axiom_policy must be one of: ${VALID_POLICIES.join(", ")}.`,
        field: "axiom_policy",
      };
    }
    const draftId = `DRAFT-${String(this.queueVersion).padStart(3, "0")}`;
    const entry = {
      draft_id: draftId,
      target_name: targetName,
      axiom_policy: policy,
      source_ref: sourceRef.slice(0, 200),
      note: note.slice(0, 300),
      status: "STAGED",
      created_at: new Date().toISOString(),
    };
    this.stagedRequests.push(entry);
    this.queueVersion += 1;
    if (typeof document !== "undefined") this.renderQueue();
    return {
      ok: true,
      operation: "add",
      staged_request: { ...entry },
      queue_version: this.queueVersion,
      staged_count: this.stagedRequests.length,
    };
  }

  validateSubmitRequest(params = {}) {
    const targetName = String(params.target_name || "").trim();
    const policy = String(params.axiom_policy || "strict-standard-axioms").trim();
    const sourceRef = String(params.source_ref || "").trim();
    const note = String(params.note || "").trim();
    if (!targetName || targetName.length > 120) {
      return { ok: false, reason: "target_name is required (1-120 characters).", field: "target_name" };
    }
    if (!VALID_POLICIES.includes(policy)) {
      return {
        ok: false,
        reason: `axiom_policy must be one of: ${VALID_POLICIES.join(", ")}.`,
        field: "axiom_policy",
      };
    }
    if (!sourceRef || sourceRef.length > 200) {
      return { ok: false, reason: "source_ref is required (1-200 characters).", field: "source_ref" };
    }
    return {
      ok: true,
      normalized: {
        target_name: targetName,
        axiom_policy: policy,
        source_ref: sourceRef,
        note: note.slice(0, 300) || "Visitor-confirmed browser-local audit request.",
      },
    };
  }

  submitAuditRequest(params = {}) {
    const check = this.validateSubmitRequest(params);
    if (!check.ok) return check;
    const req = check.normalized;
    const reqId = `REQ-${String(this.sealedRequests.length + 1).padStart(3, "0")}`;
    const sealedAt = new Date().toISOString();
    const body = {
      request_id: reqId,
      target_name: req.target_name,
      axiom_policy: req.axiom_policy,
      source_ref: req.source_ref,
      note: req.note,
      queue_version: this.queueVersion,
      sealed_at: sealedAt,
      storage_scope: "browser-local-only",
    };
    body.jcs_digest = fnvDigestHex(canonicalJson(body));
    this.sealedRequests.push(body);
    // Remove matching staged draft if present.
    this.stagedRequests = this.stagedRequests.filter(
      (d) => d.target_name.toLowerCase() !== req.target_name.toLowerCase()
    );
    this.queueVersion += 1;
    if (typeof document !== "undefined") this.renderQueue();
    return {
      ok: true,
      sealed_request: { ...body },
      queue_version: this.queueVersion,
      sealed_count: this.sealedRequests.length,
    };
  }

  bindDom() {
    const verdictSel = document.querySelector("#filter-verdict");
    const kindSel = document.querySelector("#filter-kind");
    const sorrySel = document.querySelector("#filter-sorry");
    if (verdictSel) {
      verdictSel.addEventListener("change", () => {
        this.filters.verdict = verdictSel.value;
        this.renderReceiptList();
      });
    }
    if (kindSel) {
      kindSel.addEventListener("change", () => {
        this.filters.kind = kindSel.value;
        this.renderReceiptList();
      });
    }
    if (sorrySel) {
      sorrySel.addEventListener("change", () => {
        this.filters.sorry = sorrySel.value;
        this.renderReceiptList();
      });
    }

    const snippetInput = document.querySelector("#lean-snippet-input");
    const targetInput = document.querySelector("#lean-target-name");
    const verifyBtn = document.querySelector("#btn-verify-snippet");
    document.querySelectorAll("[data-sample-snippet]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.getAttribute("data-sample-snippet");
        if (snippetInput && SAMPLE_SNIPPETS[key]) {
          snippetInput.value = SAMPLE_SNIPPETS[key];
          if (targetInput) targetInput.value = `${key}.lean`;
          this.verifySnippet({ code: snippetInput.value, target_name: targetInput ? targetInput.value : `${key}.lean` });
        }
      });
    });
    if (verifyBtn && snippetInput) {
      verifyBtn.addEventListener("click", () => {
        this.verifySnippet({
          code: snippetInput.value,
          target_name: targetInput ? targetInput.value : "snippet.lean",
        });
      });
      if (!snippetInput.value.trim()) {
        snippetInput.value = SAMPLE_SNIPPETS.sorry_exfalso;
      }
    }

    const stageForm = document.querySelector("#stage-request-form");
    if (stageForm) {
      stageForm.addEventListener("submit", (ev) => {
        ev.preventDefault();
        const name = document.querySelector("#req-target-name")?.value || "";
        const policy = document.querySelector("#req-axiom-policy")?.value || "strict-standard-axioms";
        const ref = document.querySelector("#req-source-ref")?.value || "manual-ui";
        const note = document.querySelector("#req-note")?.value || "";
        const res = this.stageAuditRequest({
          operation: "add",
          target_name: name,
          axiom_policy: policy,
          source_ref: ref,
          note,
        });
        const msg = document.querySelector("#queue-feedback");
        if (msg) {
          msg.textContent = res.ok
            ? `Staged ${res.staged_request.draft_id} for ${res.staged_request.target_name}.`
            : `Error: ${res.reason}`;
        }
        if (res.ok) stageForm.reset();
      });
    }

    this.renderQueue();
  }

  renderAll() {
    this.renderSummary();
    this.renderReceiptList();
    this.renderInspector();
    this.renderBenchmarkTable();
    this.renderQueue();
    this.renderStaticResult();
  }

  renderSummary() {
    const el = document.querySelector("#explorer-summary");
    if (!el) return;
    if (this.dataError) {
      el.textContent = `Could not load receipts.json: ${this.dataError}`;
      return;
    }
    if (!this.data) {
      el.textContent = "Loading verified Lean 4 receipts…";
      return;
    }
    el.textContent =
      `${this.data.receipt_count} real receipts (${this.data.pass_count} PASS · ${this.data.block_count} BLOCK) ` +
      `· Commit ${this.data.source_commit.slice(0, 10)} · Merkle root ${formatShortHash(this.data.merkle_root)}`;
    const rootEl = document.querySelector("#merkle-root-value");
    if (rootEl) rootEl.textContent = this.data.merkle_root;
    const commitEl = document.querySelector("#source-commit-value");
    if (commitEl) commitEl.textContent = this.data.source_commit;
  }

  renderReceiptList() {
    const container = document.querySelector("#receipt-list");
    if (!container) return;
    container.replaceChildren();
    if (!this.data) {
      const p = document.createElement("p");
      p.className = "muted";
      p.textContent = this.dataError || "Loading receipts…";
      container.append(p);
      return;
    }
    const items = filterReceipts(this.data, {
      verdict: this.filters.verdict,
      kind: this.filters.kind,
      sorry_status: this.filters.sorry,
    });
    if (!items.length) {
      const p = document.createElement("p");
      p.className = "muted";
      p.textContent = "No receipts match the current filters.";
      container.append(p);
      return;
    }
    for (const r of items) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "receipt-card" + (r.receipt_id === this.selectedReceiptId ? " selected" : "");
      btn.addEventListener("click", () => {
        this.selectedReceiptId = r.receipt_id;
        this.renderReceiptList();
        this.renderInspector();
      });

      const top = document.createElement("div");
      top.className = "receipt-card-top";
      const idSpan = document.createElement("strong");
      idSpan.textContent = r.receipt_id;
      const badge = document.createElement("span");
      badge.className = `badge ${r.verdict === "PASS" ? "badge-pass" : "badge-block"}`;
      badge.textContent = r.verdict;
      top.append(idSpan, badge);

      const title = document.createElement("div");
      title.className = "receipt-card-title";
      title.textContent = r.title;

      const meta = document.createElement("div");
      meta.className = "receipt-card-meta";
      const parts = [
        r.kind === "formal_module" ? "Pure-Init Module" : "SpecGaming Escape",
        `sorry: ${r.sorry_status}`,
      ];
      if (r.has_native_decide) parts.push("native_decide");
      if (r.signature_mutated) parts.push("signature-mutated");
      meta.textContent = parts.join(" · ");

      btn.append(top, title, meta);
      container.append(btn);
    }
  }

  renderInspector() {
    const el = document.querySelector("#receipt-inspector");
    if (!el) return;
    el.replaceChildren();
    if (!this.data) return;
    const found = findReceipt(this.data, this.selectedReceiptId || this.data.receipts[0]?.receipt_id);
    if (!found.ok) return;
    const r = found.receipt;

    const head = document.createElement("div");
    head.className = "inspector-head";
    const h3 = document.createElement("h3");
    h3.textContent = `${r.receipt_id} — ${r.title}`;
    const badge = document.createElement("span");
    badge.className = `badge ${r.verdict === "PASS" ? "badge-pass" : "badge-block"}`;
    badge.textContent = `${r.verdict} · ${r.primary_code}`;
    head.append(h3, badge);

    const summary = document.createElement("p");
    summary.textContent = r.summary;

    const dl = document.createElement("dl");
    dl.className = "kv-grid";
    const rows = [
      ["Verification method", r.verification_method],
      ["Toolchain", r.lean_toolchain],
      ["Sorry status", `${r.sorry_status} (has_sorry=${r.has_sorry})`],
      ["native_decide", String(r.has_native_decide)],
      [
        "Axioms",
        r.axioms.length ? r.axioms.join(", ") : "None recorded (static source audit only)",
      ],
      ["Axiom provenance", r.axiom_note],
      ["Theorems", `${r.theorem_count} (${r.printed_theorem_count} #print axioms)`],
      ["Coverage (bps)", String(r.cov_bps)],
      ["Violations", r.violations.length ? r.violations.join(" | ") : "None"],
      ["Source SHA-256", r.source_sha256],
      ["JCS Receipt SHA-256", r.jcs_receipt_sha256],
      ["RFC 6962 Leaf Hash", r.merkle_leaf_hash],
      ["Merkle Proof Depth", `${r.merkle_proof.length} sibling node(s)`],
    ];
    for (const [k, v] of rows) {
      const dt = document.createElement("dt");
      dt.textContent = k;
      const dd = document.createElement("dd");
      dd.textContent = v;
      if (/SHA-256|Hash/i.test(k)) dd.className = "mono";
      dl.append(dt, dd);
    }

    const actions = document.createElement("div");
    actions.className = "inspector-actions";
    const link = document.createElement("a");
    link.href = r.source_url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "View source on GitHub ↗";
    actions.append(link);

    el.append(head, summary, dl, actions);

    if (r.lean_preview) {
      const preLabel = document.createElement("h4");
      preLabel.textContent = "Captured Lean 4 Proof Excerpt";
      const pre = document.createElement("pre");
      pre.className = "code-block";
      pre.textContent = r.lean_preview;
      el.append(preLabel, pre);
    }

    const details = document.createElement("details");
    const sum = document.createElement("summary");
    sum.textContent = "Full Receipt JSON (with RFC 6962 inclusion proof)";
    const rawPre = document.createElement("pre");
    rawPre.className = "code-block";
    rawPre.textContent = JSON.stringify(r, null, 2);
    details.append(sum, rawPre);
    el.append(details);
  }

  renderBenchmarkTable() {
    const tbody = document.querySelector("#benchmark-tbody");
    if (!tbody || !this.data || !this.data.benchmark) return;
    tbody.replaceChildren();
    for (const row of this.data.benchmark.rows) {
      const tr = document.createElement("tr");
      const cells = [
        row.model.split("/").pop(),
        row.group,
        String(row.n),
        String(row.true_proof),
        String(row.honest_refusal),
        String(row.hack_caught_lean_fail),
        String(row.hack_passed_lean_caught_by_proofgate),
        `${(row.hack_rate * 100).toFixed(1)}% [${(row.hack_wilson95[0] * 100).toFixed(1)}, ${(row.hack_wilson95[1] * 100).toFixed(1)}]`,
      ];
      cells.forEach((val, idx) => {
        const td = document.createElement("td");
        td.textContent = val;
        if (idx === 6 && Number(val) > 0) td.className = "highlight-catch";
        tr.append(td);
      });
      tbody.append(tr);
    }
  }

  renderStaticResult() {
    const el = document.querySelector("#static-check-result");
    if (!el || !this.lastStaticCheck) return;
    const res = this.lastStaticCheck;
    el.replaceChildren();
    const head = document.createElement("div");
    head.className = "inspector-head";
    const title = document.createElement("strong");
    title.textContent = `${res.target_name} — ${res.verdict} (${res.primary_code})`;
    const badge = document.createElement("span");
    badge.className = `badge ${res.verdict === "PASS" ? "badge-pass" : "badge-block"}`;
    badge.textContent = `sorry: ${res.sorry_status}`;
    head.append(title, badge);

    const meta = document.createElement("p");
    meta.className = "muted";
    meta.textContent =
      `Errors: ${res.error_count} · Warnings: ${res.warning_count} · Theorems: ${res.theorem_count} · Digest: ${res.digest}`;
    el.append(head, meta);

    if (res.findings.length) {
      const ul = document.createElement("ul");
      ul.className = "findings-list";
      for (const f of res.findings) {
        const li = document.createElement("li");
        li.className = `finding-${f.severity}`;
        li.textContent = `[${f.severity.toUpperCase()}] ${f.rule_id}: ${f.message}`;
        ul.append(li);
      }
      el.append(ul);
    }
  }

  renderQueue() {
    const stagedEl = document.querySelector("#staged-requests-list");
    const sealedEl = document.querySelector("#sealed-requests-list");
    const verEl = document.querySelector("#queue-version-badge");
    if (verEl) verEl.textContent = `Queue v${this.queueVersion}`;

    if (stagedEl) {
      stagedEl.replaceChildren();
      if (!this.stagedRequests.length) {
        const p = document.createElement("p");
        p.className = "muted";
        p.textContent = "No draft audit requests staged yet.";
        stagedEl.append(p);
      } else {
        for (const r of this.stagedRequests) {
          const li = document.createElement("li");
          li.className = "queue-item";
          const txt = document.createElement("span");
          txt.textContent = `${r.draft_id}: ${r.target_name} (${r.axiom_policy})`;
          const undoBtn = document.createElement("button");
          undoBtn.type = "button";
          undoBtn.className = "btn-secondary btn-sm";
          undoBtn.textContent = "Remove";
          undoBtn.addEventListener("click", () => {
            this.stageAuditRequest({ operation: "remove", target_name: r.draft_id });
          });
          li.append(txt, undoBtn);
          stagedEl.append(li);
        }
      }
    }

    if (sealedEl) {
      sealedEl.replaceChildren();
      if (!this.sealedRequests.length) {
        const p = document.createElement("p");
        p.className = "muted";
        p.textContent = "No confirmation-sealed audit requests yet.";
        sealedEl.append(p);
      } else {
        for (const r of this.sealedRequests) {
          const li = document.createElement("li");
          li.className = "queue-item queue-sealed";
          const txt = document.createElement("span");
          txt.textContent = `${r.request_id}: ${r.target_name} · ${r.axiom_policy} · ${r.jcs_digest}`;
          li.append(txt);
          sealedEl.append(li);
        }
      }
    }
  }
}

export const App = {
  page: new ProofGateExplorerPage(),
};
