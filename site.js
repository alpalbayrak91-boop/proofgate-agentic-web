// Mounts the Open Agentic Web runtime in the page's #assistant section.
// Points the runtime at this folder so manifest, network, receipts, and actions work on
// both domain root and GitHub Pages subpaths.
import { App } from "./script.js";

const MAX_PEER_REQUEST_CHARS = 140;
const INVISIBLE_OR_BIDI_RE = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]|\uDB40[\uDC00-\uDC7F]/;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const SECRET_TOKEN_RE = /\b(?:Bearer\s+\S+|sk-[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9]{12,}|github_pat_[A-Za-z0-9_]{12,}|AIza[0-9A-Za-z_-]{16,}|AKIA[0-9A-Z]{12,})\b/i;
const LEAN_CODE_RE = /`{3}|#print\s+axioms\b|#eval\b|#check\b|:=\s*by\b|\b(?:theorem|lemma|axiom|def)\s+[A-Za-z0-9_']+\s*[:({]/;

export class AssistantMount {
  static MAX_PEER_REQUEST_CHARS = MAX_PEER_REQUEST_CHARS;

  static GREETING =
    "I can inspect real ProofGate Lean 4 receipts (axioms, sorry status, Merkle root), explain SpecGaming-Lean v0 catches, check a Lean snippet statically, ask partner CiteGuard Desk (with your consent) whether a paper DOI or title is retracted, or queue a confirmation-gated audit request.";

  static DIALOGS = {
    submit_audit_request: {
      title: "Seal this Lean 4 audit request?",
      sentence:
        "This records a sealed audit request receipt in your browser-local audit log (nothing is sent to an external server). Confirm only if the details below are correct.",
      confirm: "Seal audit request",
      decline: "Don't seal",
    },
  };

  static async start() {
    const status = document.querySelector("#assistant-status");
    const siteBase = new URL("./", import.meta.url).href;
    try {
      const { boot } = await import("./runtime/index.js");
      const booted = await boot("#agent-app", {
        originUrl: siteBase,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
      });
      AssistantMount.engine = booted.engine;
      AssistantMount.defaultReview = booted.engine.onActionConfirm;
      booted.engine.onActionConfirm = AssistantMount.review;
      AssistantMount.defaultConsent = booted.engine.onConsent;
      booted.engine.onConsent = AssistantMount.consent;
      const needsKey = AssistantMount.needsKey(booted.engine);
      status.textContent = needsKey
        ? "Assistant ready — add your LLM provider key in AI model settings below to chat."
        : "Assistant connected to ProofGate Lean 4 Explorer.";
      if (!needsKey) {
        AssistantMount.greet();
      }
      return booted.engine;
    } catch (error) {
      status.textContent = "The assistant could not load. You can still use the receipt explorer and static Lean gate above.";
      console.error("Assistant startup failed", error);
      return null;
    }
  }

  static needsKey(engine) {
    return !engine.mockLLM
      && !engine.publisherFundedLLM
      && (!engine.byokKey || engine.byokKey === "demo");
  }

  static greet() {
    const first = document.querySelector("#ns-msgs .ns-msg.bot");
    if (first) {
      first.textContent = AssistantMount.GREETING;
    }
  }

  static async review(items) {
    let confirmed = false;
    const pageOrigin = new URL(document.URL).origin;
    if (items.length > 1) {
      for (const item of items) {
        if (item.origin === pageOrigin && Object.hasOwn(AssistantMount.DIALOGS, item.action)) {
          throw new Error(`Nothing ran. "${AssistantMount.DIALOGS[item.action].confirm}" needs its own confirmation.`);
        }
      }
    }
    const own = items.length === 1 && items[0].origin === pageOrigin;
    if (own && Object.hasOwn(AssistantMount.DIALOGS, items[0].action)) {
      const content = AssistantMount.dialogContent(items[0]);
      if (content.refusal) {
        throw new Error(content.refusal);
      }
      confirmed = await new Promise(AssistantMount.openDialog.bind(null, content));
    } else {
      confirmed = await AssistantMount.defaultReview(items);
    }
    AssistantMount.keepFocusInChat();
    return confirmed;
  }

  // Enforces outbound data minimization before opening a partner consent card:
  // 1) fits verbatim on the runtime's 140-char consent preview (no hidden tail),
  // 2) single-line plain query without BiDi/tag steganography,
  // 3) no emails, API keys, tokens, or Lean 4 proof/code dumps.
  static validatePeerRequest(info) {
    const raw = typeof info?.requestText === "string" ? info.requestText : "";
    if (!raw.trim()) {
      return {
        ok: false,
        reason: "Refused peer request: outbound query cannot be empty. Send only a paper DOI or title.",
      };
    }
    if (raw.length > MAX_PEER_REQUEST_CHARS) {
      return {
        ok: false,
        reason: `Refused peer request: outbound query is ${raw.length} characters (limit ${MAX_PEER_REQUEST_CHARS} so the entire request is visible on the consent card). Send only a paper DOI or title.`,
      };
    }
    if (/[\r\n]/.test(raw)) {
      return {
        ok: false,
        reason: "Refused peer request: multi-line text is not allowed. Send only a single-line paper DOI or title.",
      };
    }
    if (INVISIBLE_OR_BIDI_RE.test(raw)) {
      return {
        ok: false,
        reason: "Refused peer request: invisible or bidirectional control characters are not allowed.",
      };
    }
    if (EMAIL_RE.test(raw) || SECRET_TOKEN_RE.test(raw)) {
      return {
        ok: false,
        reason: "Refused peer request: email addresses, API keys, and tokens must never be sent to a partner site.",
      };
    }
    if (LEAN_CODE_RE.test(raw)) {
      return {
        ok: false,
        reason: "Refused peer request: Lean 4 code snippets must stay local; send only a paper DOI or title to CiteGuard Desk.",
      };
    }
    return { ok: true };
  }

  // Fail-closed consent hook (PR #293): runtime treats anything except "allow",
  // "always", or "decline" as a decline, and validatePeerRequest rejects oversized
  // or sensitive payloads before any consent card or peer network fetch.
  static async consent(info) {
    if (info && info.kind === "network") {
      const check = AssistantMount.validatePeerRequest(info);
      if (!check.ok) {
        throw new Error(check.reason);
      }
    }
    const answer = AssistantMount.defaultConsent(info);
    AssistantMount.focusConsentCard();
    const decision = await answer;
    AssistantMount.keepFocusInChat();
    return decision;
  }

  static focusConsentCard() {
    const cards = document.querySelectorAll("#ns-msgs .ns-consent");
    const card = cards[cards.length - 1];
    const title = card ? card.querySelector(".ns-consent-title") : null;
    if (!title) return;
    card.setAttribute("role", "group");
    card.setAttribute("aria-label", title.textContent);
    const active = document.activeElement;
    if (active && active !== document.body && !active.closest("#agent-app")) return;
    title.tabIndex = -1;
    title.focus();
  }

  static dialogContent(item) {
    let details = {};
    try {
      details = AssistantMount.reviewDetails(item.action, item.arguments) || {};
    } catch (error) {
      console.error("Could not add details to confirmation dialog", error);
    }
    return {
      ...AssistantMount.DIALOGS[item.action],
      details,
      refusal: details.refusal,
      exact: `${item.action} on ${item.origin} (${item.effect})\n${JSON.stringify(item.arguments, null, 2)}`,
    };
  }

  static reviewDetails(action, args = {}) {
    if (action === "submit_audit_request") {
      const check = App.page.validateSubmitRequest(args);
      if (!check.ok) {
        return { refusal: check.reason };
      }
      const n = check.normalized;
      return {
        "Target": n.target_name,
        "Axiom policy": n.axiom_policy,
        "Source reference": n.source_ref,
        "Note": n.note,
        "Storage": "Browser-local audit log only (no external write)",
      };
    }
    return {};
  }

  static openDialog(content, resolve) {
    const dialog = document.createElement("dialog");
    dialog.className = "assistant-review";
    dialog.setAttribute("aria-labelledby", "assistant-review-title");
    const heading = document.createElement("h2");
    heading.id = "assistant-review-title";
    heading.textContent = content.title;
    heading.tabIndex = -1;
    heading.autofocus = true;
    const sentence = document.createElement("p");
    sentence.textContent = content.sentence;
    dialog.append(heading, sentence);

    const exact = document.createElement("details");
    const exactLabel = document.createElement("summary");
    exactLabel.textContent = "Technical details";
    const exactText = document.createElement("pre");
    exactText.textContent = content.exact;
    exact.append(exactLabel, exactText);

    const entries = Object.entries(content.details);
    if (entries.length) {
      const list = document.createElement("dl");
      for (const [label, value] of entries) {
        const term = document.createElement("dt");
        term.textContent = label;
        const description = document.createElement("dd");
        description.textContent = String(value);
        list.append(term, description);
      }
      dialog.append(list);
    } else {
      exact.open = true;
    }

    const confirmButton = document.createElement("button");
    confirmButton.textContent = content.confirm;
    confirmButton.addEventListener("click", dialog.close.bind(dialog, "confirm"));
    const declineButton = document.createElement("button");
    declineButton.className = "assistant-decline";
    declineButton.textContent = content.decline;
    declineButton.addEventListener("click", dialog.close.bind(dialog, "decline"));
    dialog.addEventListener("close", AssistantMount.finishDialog.bind(null, dialog, resolve));
    dialog.append(exact, confirmButton, declineButton);
    document.body.append(dialog);
    dialog.showModal();
  }

  static finishDialog(dialog, resolve) {
    dialog.remove();
    resolve(dialog.returnValue === "confirm");
  }

  static keepFocusInChat() {
    if (document.activeElement === document.body || document.activeElement === null) {
      document.querySelector("#ns-input")?.focus();
    }
  }
}

if (typeof window !== "undefined") {
  App.page.confirmAction = (action, args) =>
    AssistantMount.review([{
      action,
      origin: new URL(document.URL).origin,
      effect: "irreversible",
      arguments: args,
    }]);
  await AssistantMount.start();
}
