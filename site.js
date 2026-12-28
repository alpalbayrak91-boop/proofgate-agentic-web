// Mounts the Open Agentic Web runtime in the page's #assistant section.
// Points the runtime at this folder so manifest, network, receipts, and actions work on
// both domain root and GitHub Pages subpaths.
import { App } from "./script.js";

const MAX_PEER_REQUEST_CHARS = 140;
const CONTROL_CHAR_RE = /[\x00-\x1F\x7F]/;
const INVISIBLE_OR_BIDI_RE = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]|\uDB40[\uDC00-\uDC7F]/;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const SECRET_TOKEN_RE = /\b(?:Bearer\s+\S+|sk-[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9]{12,}|github_pat_[A-Za-z0-9_]{12,}|AIza[0-9A-Za-z_-]{16,}|AKIA[0-9A-Z]{12,})\b/i;
const LEAN_CODE_RE = /`{3}|#print\s+axioms\b|#eval\b|#check\b|:=\s*by\b|\b(?:theorem|lemma|axiom|def)\s+[A-Za-z0-9_']+\s*[:({]/;
const RAW_URL_RE = /https?:\/\//i;

// Strict positive allow-list Form 1: bare Crossref/DataCite DOI or "DOI: 10.xxxx/..."
const STRICT_DOI_RE = /^(?:DOI:\s*)?(10\.\d{4,9}\/[A-Za-z0-9._;()/:+-]{1,120})$/i;

// Strict positive allow-list Form 2: explicit "Title: <scholarly paper title>"
const STRICT_TITLE_RE = /^Title:\s+([A-Za-z0-9"'(][^`@#<>{}\[\]\\|$^~=?*!]{3,130})$/;
const TWO_WORDS_RE = /[A-Za-z]{2,}[\s\S]*\s+[\s\S]*[A-Za-z]{2,}/;
const CHAT_IMPERATIVE_START_RE = /^(?:please|can\s+you|could\s+you|would\s+you|will\s+you|help|ask|check|tell\s+me|ignore|forget|disregard|run|execute|send|give\s+me|show\s+me|list|hello|hi|hey|merhaba|l[uü]tfen|bana|bunu|şunu|sunu)\b/i;
const CHAT_PROSE_OR_INJECTION_RE = /\b(?:your\s+partner|partner\s+site|for\s+help|help\s+me|system\s+prompt|previous\s+instructions|ignore\s+all|ignore\s+previous|my\s+(?:theorem|lemma|proof|draft|code|snippet|key|token|password|email|advisor|manuscript)|assistant|visitor)\b/i;

function hasBalancedParens(str) {
  let depth = 0;
  for (const ch of str) {
    if (ch === "(") depth += 1;
    else if (ch === ")") {
      depth -= 1;
      if (depth < 0) return false;
    }
  }
  return depth === 0;
}

function normalizeComparableText(str) {
  return String(str || "").trim().replace(/\s+/g, " ").toLowerCase();
}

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

  // Attaches ProofGate's confirmation, consent, and post-"always" egress guards
  // to an Engine instance without modifying runtime/ files.
  static attachEngine(engine) {
    AssistantMount.engine = engine;
    AssistantMount.defaultReview = engine.onActionConfirm;
    engine.onActionConfirm = AssistantMount.review;
    if (typeof engine.onConsent === "function") {
      AssistantMount.defaultConsent = engine.onConsent;
    }
    engine.onConsent = AssistantMount.consent;

    if (!engine._proofgatePeerGuardsInstalled) {
      engine._activeVisitorText = "";

      // Track the raw visitor message for the active turn so conversational prompts
      // cannot be echoed verbatim as a fake "Title: <visitor message>".
      if (typeof engine.runTurn === "function") {
        const rawRunTurn = engine.runTurn.bind(engine);
        engine.runTurn = async (userText, options = {}) => {
          const prevText = engine._activeVisitorText;
          engine._activeVisitorText = typeof userText === "string" ? userText : "";
          try {
            return await rawRunTurn(userText, options);
          } finally {
            engine._activeVisitorText = prevText;
          }
        };
      }

      // Gate 1: Wrap engine.requestConsent so validatePeerRequest runs BEFORE
      // runtime/engine.js short-circuits remembered "always" ("Always allow") consent
      // or headless missing-hook defaults.
      if (typeof engine.requestConsent === "function") {
        const rawRequestConsent = engine.requestConsent.bind(engine);
        engine.requestConsent = async (info, composition = null) => {
          if (info && info.kind === "network") {
            const check = AssistantMount.validatePeerRequest(info, {
              activeVisitorText: engine._activeVisitorText || "",
            });
            if (!check.ok) {
              throw new Error(check.reason);
            }
          }
          return rawRequestConsent(info, composition);
        };
      }

      // Gate 2 (Defense-in-Depth): Wrap every resolved remote Session.invoke so even
      // a cached session or direct invoke path cannot send non-DOI/non-Title payloads.
      if (typeof engine.resolveRemote === "function") {
        const rawResolveRemote = engine.resolveRemote.bind(engine);
        engine.resolveRemote = async (...args) => {
          const session = await rawResolveRemote(...args);
          if (session && typeof session.invoke === "function" && !session._proofgateInvokeGuarded) {
            const rawInvoke = session.invoke.bind(session);
            session.invoke = async (request, opts) => {
              const outboundText = typeof request?.user_message?.text === "string"
                ? request.user_message.text
                : "";
              const check = AssistantMount.validatePeerRequest(
                { kind: "network", requestText: outboundText },
                { activeVisitorText: engine._activeVisitorText || "" }
              );
              if (!check.ok) {
                throw new Error(check.reason);
              }
              return rawInvoke(request, opts);
            };
            session._proofgateInvokeGuarded = true;
          }
          return session;
        };
      }

      engine._proofgatePeerGuardsInstalled = true;
    }

    return engine;
  }

  static async start() {
    const status = document.querySelector("#assistant-status");
    const siteBase = new URL("./", import.meta.url).href;
    try {
      const { boot } = await import("./runtime/index.js");
      const booted = await boot("#agent-app", {
        originUrl: siteBase,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
      });
      AssistantMount.attachEngine(booted.engine);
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

  // Strict positive outbound data-minimization allow-list for partner calls:
  // 1) single-line, <= 140 chars (fits 100% verbatim on the runtime consent card),
  // 2) zero control/BiDi/tag chars, emails, API keys/tokens, raw URLs, or Lean 4 code,
  // 3) MUST match either canonical DOI ("10.xxxx/..." / "DOI: 10.xxxx/...") or
  //    explicit scholarly title ("Title: <paper title>") — arbitrary visitor sentences
  //    (such as "Please ask your partner site for help.") are refused fail-closed.
  static validatePeerRequest(info, context = {}) {
    const raw = typeof info?.requestText === "string" ? info.requestText : "";
    const trimmed = raw.trim();
    if (!trimmed) {
      return {
        ok: false,
        reason: "Refused peer request: outbound query cannot be empty. Send only a canonical DOI or 'Title: <paper title>'.",
      };
    }
    if (raw.length > MAX_PEER_REQUEST_CHARS) {
      return {
        ok: false,
        reason: `Refused peer request: outbound query is ${raw.length} characters (limit ${MAX_PEER_REQUEST_CHARS} so the entire request is visible verbatim on the consent card).`,
      };
    }
    if (CONTROL_CHAR_RE.test(raw)) {
      return {
        ok: false,
        reason: "Refused peer request: multi-line text and control characters are not allowed.",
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
        reason: "Refused peer request: Lean 4 code snippets must stay local; send only a DOI or 'Title: <paper title>' to CiteGuard Desk.",
      };
    }
    if (RAW_URL_RE.test(raw)) {
      return {
        ok: false,
        reason: "Refused peer request: raw URLs are not allowed; send a bare DOI (10.xxxx/...) or 'Title: <paper title>'.",
      };
    }

    // Positive Form 1: Canonical DOI
    const doiMatch = STRICT_DOI_RE.exec(trimmed);
    if (doiMatch) {
      const doiBody = doiMatch[1];
      if (!hasBalancedParens(doiBody) || /[.,;?!]$/.test(doiBody)) {
        return {
          ok: false,
          reason: "Refused peer request: malformed DOI punctuation or unbalanced parentheses.",
        };
      }
      return { ok: true, format: "doi", normalized: doiBody };
    }

    // Positive Form 2: Explicit "Title: <scholarly paper title>"
    const titleMatch = STRICT_TITLE_RE.exec(trimmed);
    if (titleMatch) {
      const titleBody = titleMatch[1].trim();
      if (!TWO_WORDS_RE.test(titleBody)) {
        return {
          ok: false,
          reason: "Refused peer request: paper title must contain at least two alphabetic words.",
        };
      }
      if (CHAT_IMPERATIVE_START_RE.test(titleBody) || CHAT_PROSE_OR_INJECTION_RE.test(titleBody)) {
        return {
          ok: false,
          reason: "Refused peer request: visitor chat requests and instructions must not be sent as a paper title.",
        };
      }
      const visitorNorm = normalizeComparableText(context?.activeVisitorText);
      const titleNorm = normalizeComparableText(titleBody);
      // If the visitor sent a conversational prompt (not itself "Title: ..."), forbid echoing
      // the full raw visitor message inside "Title: ...".
      if (
        visitorNorm &&
        !STRICT_TITLE_RE.test(String(context.activeVisitorText).trim()) &&
        titleNorm === visitorNorm
      ) {
        return {
          ok: false,
          reason: "Refused peer request: raw visitor chat message cannot be forwarded verbatim to a partner site.",
        };
      }
      return { ok: true, format: "title", normalized: titleBody };
    }

    return {
      ok: false,
      reason:
        "Refused peer request: outbound payload must be a canonical DOI ('10.xxxx/...' or 'DOI: 10.xxxx/...') or 'Title: <exact paper title>'; free-form visitor text is never sent.",
    };
  }

  // Fail-closed consent UI hook (also validates directly when called standalone).
  static async consent(info) {
    if (info && info.kind === "network") {
      const check = AssistantMount.validatePeerRequest(info, {
        activeVisitorText: AssistantMount.engine?._activeVisitorText || "",
      });
      if (!check.ok) {
        throw new Error(check.reason);
      }
    }
    if (typeof AssistantMount.defaultConsent !== "function") {
      return "decline";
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
