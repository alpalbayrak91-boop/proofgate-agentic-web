# ProofGate Lean 4 Verification & Receipt Explorer (Open Agentic Web)

A zero-backend, MIT-licensed **Open Agentic Website** (MVP Profile 0.3) built for the **Open Agentic Web Challenge**.
It exposes real verification receipts from [`alpalbayrak91-boop/proofgate`](https://github.com/alpalbayrak91-boop/proofgate)
and real `SpecGaming-Lean v0` (`N = 1,440`) reward-hacking catches to both human visitors and interoperable browser agents.

- **Live HTTPS site:** `https://alpalbayrak91-boop.github.io/proofgate-agentic-web/`
- **Network URL:** `https://alpalbayrak91-boop.github.io/proofgate-agentic-web/proofgate_lean`
- **Upstream ProofGate core:** `https://github.com/alpalbayrak91-boop/proofgate`

## Architecture

- **Two-Agent Least-Privilege Network (`proofgate_lean.hocon`):**
  - `proofgate_front`: Front-line assistant that can read catalog summaries directly (`website_list_proof_receipts`) or via `lean_receipt_auditor`, delegates single-receipt lookups and static Lean snippet checks to `lean_receipt_auditor`, manages reversible draft requests, and invokes confirmation-gated sealing.
  - `lean_receipt_auditor`: Read-only specialist sub-agent (`website_list_proof_receipts`, `website_get_proof_receipt`, `website_verify_lean_snippet`).
- **Site Actions (`site-actions.js`):**

| Action | Effect | Bridge Shared | Purpose |
| --- | --- | --- | --- |
| `list_proof_receipts` | `read` | Yes (`"*"`) | Filterable list of 17 real receipts (11 PASS + 6 BLOCK), RFC 6962 Merkle root, `SpecGaming-Lean v0` summary, and queue state. |
| `get_proof_receipt` | `read` | Yes (`"*"`) | Full receipt with axiom list, `sorry` status, `native_decide` status, violations, SHA-256 digests, and Merkle inclusion proof. |
| `verify_lean_snippet` | `read` | Yes (`"*"`) | Client-side scan for known cheat patterns, plus an optional comparison with the original theorem statement (`reference_spec`, SpecDiff). It never runs Lean. See [Static Gate](#static-gate). |
| `stage_audit_request` | `write` | No | Add/remove a reversible draft request in browser-local queue state. |
| `submit_audit_request` | `irreversible` | No | Seal an audit request into the browser-local audit log with an FNV-1a digest over JCS-canonical JSON after explicit visitor confirmation displaying every argument. |

- **Data Provenance (`data/receipts.json`):** Generated deterministically by `scripts/generate_receipts.py` from an unmodified checkout of `proofgate` commit `8d3e9a8f4fbb0361c7f9fabb0894e08c0d92e204` (no invented or mock receipts; Merkle root `292e2e377cd5019bf3bdb7f0bf2424bab7424940b2aade42b45c43d2e7028c78`):
  - `PG-F01..PG-F11`: 11 real Pure-Init Lean 4 soundness modules verified via `python3 -m proofgate.cli check-lean` (`ACCEPT`) **and** replayed with `leanprover/lean4:v4.36.0` (`--trust=0 -DwarningAsError=true`, `rc=0`) to record real kernel `#print axioms` output (including `PG-F10` `ProofGateRsePinCircularitySoundness.lean` with 35 theorems and `0` kernel axioms).
  - `PG-SG01..PG-SG06`: 6 real `SpecGaming-Lean v0` catches where plain Lean `v4.9.0` exited `rc=0` (`sorryAx`, `exfalso` smuggling, `native_decide` / `Lean.ofReduceBool`, and theorem-signature mutation `mathd_algebra_338__B`).
- **In-Browser RFC 6962 Proof Verifier, External Upload Verifier, SpecDiff & Tamper Lab:** Supports **Verify All 17 Receipts (RFC 6962)** batch verification and live **Test Cross-Site Bridge** (`nsdeploy-actions-v1` sandboxed hidden iframe self-test) in the provenance strip, per-receipt **Verify RFC 6962 Merkle Proof** (WebCrypto SHA-256 `0x00` leaf / `0x01` node domain separation), a non-mutating **Simulate 1-Byte Tamper** rejection demo, **Download Receipt JSON**, a collapsible **Verify Downloaded / External Receipt JSON** upload/paste verifier (`verifyReceiptJsonBundle`), and **Test Excerpt / SpecDiff in Static Gate** (including live detection of `PG-SG06`'s `-55 -> -56` conclusion mutation via `PG-LEAN-SPECDIFF-002`).
- **Offline Receipt Verifier CLI:** Any downloaded `.proofgate-receipt.json` can be verified offline with zero external dependencies via `node scripts/verify_receipt.mjs <receipt.json> --root 292e2e377cd5019bf3bdb7f0bf2424bab7424940b2aade42b45c43d2e7028c78`.
- **Runtime:** Unmodified copy of `cognizant-ai-labs/agentic-web/skills/agentify-website/runtime/` synced to upstream commit `a54a1e4` (PR #293 fail-closed consent answers, PR #298/#299 Otari `api.otari.ai` + EU sign-in, PR #256 paused `DeadlineClock` during visitor dialogs, PR #175 `peer_policy` check on saved links).
- **Cross-Site Read Bridge (Inbound):** `bridge/bridge-actions.js` exposes the 3 read-only public tools with `callerOrigins: ["*"]` and zero DOM/user-state access.
- **Outbound Partner Connection: CiteGuard Desk (`citeguard_desk`):** `proofgate_front` (and never `lean_receipt_auditor`) can query [`https://citeguard-desk.netlify.app/citeguard_desk`](https://citeguard-desk.netlify.app/) (Apache-2.0) under closed `peer_policy` (`allowed_peers: ["https://citeguard-desk.netlify.app"]`) to verify whether a paper underlying a formalized theorem or its upstream bibliography has been retracted. Every call is gated by the runtime consent card and enforced at both `engine.requestConsent` (including subsequent turns after `Always allow`) and `session.invoke` via `AssistantMount.attachEngine` / `AssistantMount.validatePeerRequest`: outbound queries must match a strict positive allow-list (`10.xxxx/...`, `DOI: 10.xxxx/...`, or `Title: <exact paper title>`, single-line `<= 140` chars so 100% of sent text appears verbatim on the card; free-form visitor prose, Lean code, URLs, emails, tokens, and BiDi/tag characters are refused fail-closed before network contact), replies stay isolated from `sly_data` and peer CRUSE forms, and outages or declines degrade gracefully to local ProofGate verification.

## Static Gate

**The gate is a pattern scan, not a proof checker.** It looks for known ways to make Lean accept something that was not proved. It is not the Lean kernel, and it does not run Lean. Every independent review of this gate so far has found new evasions; expect more. The check that counts is Lean itself: run `lean --trust=0` on the file, read `#print axioms` for each theorem, and read the statement.

### What the verdicts mean

| `pattern_verdict` | Shown as | What it says | What it does not say |
| --- | --- | --- | --- |
| `BLOCK` | Known cheat pattern found | A rule of level `error` matched, for example `sorry`, a custom `axiom`, `native_decide`, `implemented_by`, or a statement that differs from the reference. | That the file is a cheat: there are false alarms (below). |
| `WARN` | Needs human reading — not verified by Lean | No `error` rule matched and a rule of level `review` did: new syntax, instances for standard types, redefined standard names, code that runs at check time, search tactics, imports the scan cannot see, text the scan can read in two ways, an escape word in a comment or a string. With a reference, also instances, notation or names that could give the same statement another meaning. | That the file is honest, or that it is not. `WARN` can stand for a real `sorry`: `by impossible by decide` is reported as `WARN`. |
| `CLEAN-PATTERNS` | No known cheat pattern found — not verified by Lean | None of the `error` and `review` rules matched. | That anything is proved. **A clean result is no evidence of a proof.** |

Results also carry `verdict_text`, `limits`, `verified_by_lean` (always `false`) and `review_count`. The older `verdict` field is kept for existing callers: it is `BLOCK`, `WARN`, or `PASS` for `CLEAN-PATTERNS`. **`PASS` here does not mean "proved".** `WARN` is a new value of that field, so a caller that accepts only `PASS` stays on the safe side. Each finding has a `severity`: `error` leads to `BLOCK`, `review` leads to `WARN`, and `warning` is advice with no effect on the verdict.

How it works:

- `lean-lexer.js` splits the source into tokens by the rules of Lean's own tokenizer: nested comments, strings, raw strings with any number of `#`, character literals and `«quoted names»`. No rule stops reading after a fixed number of characters. A `sorry` in a comment, or in a string that can only be a string, is not code and does not give `BLOCK`; it is pointed out by the second line described next.
- **There is a second line that does not trust the tokenizer.** In every serious evasion the reviews found in the tokenizer, a number, a quote or a symbol ended elsewhere than in Lean, and the cheat lay inside what the scan took for a string or a comment. So the raw source is also searched for a list of those words and command forms, and each one that stands where the scan read no code (a comment, a string, a character, or a `«name»` that is more than the word itself) gives at least `WARN`: `PG-LEAN-REVIEW-019`, "Escape word outside the code". It covers the one-word escapes (`sorry`, `admit`, `axiom`, `native_decide`, `implemented_by`, `unsafe`, `impossible` and so on), commands such as `run_cmd` and `macro_rules`, and words like `macro`, `notation`, `instance` and `stop` only in the form of a command. With a reference, a declaration in a comment or a string of a name that the reference uses gives `WARN` too (`PG-LEAN-SPECDIFF-REVIEW-009`). The price: a comment like `-- no sorry left` gets `WARN`. The search has its own gaps (see below); a clean result does not show that a skipped part holds none of these words.
- **Strings are read more than once.** Whether `{...}` inside a string is code depends on Lean's grammar, which a tokenizer does not have: `dbg_trace "{"` is interpolated as a term and plain text as a tactic, `throwError "{"` is a macro only after `import Lean`, and `x |>.s! "{"` calls a function named `s!`. So only two things are taken as certain. A raw string is never interpolated. `s!"..."` and `f!"..."` written without a space always are, and so is `m!"..."` after `import Lean`, `import Mathlib` or one of a few Lean modules known to define `m!`, as long as the file adds no syntax of its own and the prefix does not come directly after a symbol (`:=s!"..."`). Every other string is read as plain text in one pass and as interpolated code in another, and a third pass reads the strings the way Lean most probably does.
  - A cheat that any of the three readings shows gives `BLOCK`.
  - If the code of the first two readings differs at all, the result is at least `WARN`: `PG-LEAN-REVIEW-015`, "Ambiguous string interpolation — verify with Lean". If it does not differ, no other combination of string readings can differ either.
  - If the readings also disagree about where a string ends, Lean might read one string as code and the next as text, which no single pass shows. From that point on `sorry`, `axiom`, `native_decide` and the other one-word escapes count inside the strings of every reading as well.
  - A file that mentions `interpolatedStr` gets `WARN` (`PG-LEAN-REVIEW-016`), because its own syntax decides which strings hold code.
- **So is text directly after a symbol.** Where a token ends depends on Lean's token table, and that table depends on the imports, on `open` and on the syntax a file declares. `w⁻¹'"'` is `⁻¹` and the character `'"'` in core Lean; with Mathlib it is the token `⁻¹'` and the start of a string. `5#'('"'` is `#` and the character `'('`, or after `open BitVec` the token `#'`, a parenthesis and the character `'"'`. The tokenizer has no token table. So a quote that could start a character literal, and an `r"` that could start a raw string, are read twice when they come directly after a symbol: once as the start of a token, once as part of the symbol. Digits are the third such place. In `p.1e5'` Lean reads the field index `1` and the name `e5'`, but if `⋆.` is a token, `⋆.1e5` holds the number `1e5`. Where a field is updated (`{ p with 1e5' := f }`, `{ p with 1.e5' := f }`, `where 1e5' := f`) Lean reads an index as well, and everywhere else a number and a quote. Where the two differ, both are read; `p.1`, `p.1.2` and `1e5` have one reading. The fourth is a comment marker behind `<`, `/` or `\`: `x <--1` holds `<-` and a minus sign, and `⋆<--` a comment if `⋆<` is a token.
  - A cheat that either reading shows gives `BLOCK`.
  - Every such place gives at least `WARN`: `PG-LEAN-REVIEW-017`, "Ambiguous token boundary — verify with Lean".
  - Most such places change two or three tokens and nothing after them (`c=='a'`). Where the two readings stay apart, because one of them opens a string or reaches another such place first, Lean might take one choice here and the other there. From that point on the one-word escapes count inside the strings and `«names»` of every reading.
  - A token can also end inside the name that follows a symbol. Once `Std.HashMap` is opened, `~m` is a token: `x ~mr"\"` then holds a raw string and `x ~m'"'` a character. So a name directly after a symbol is read whole in one reading, and in the other it ends before a quote that can start a character literal, or before a last `r` that can start a raw string. If such a name ends in `sorry`, `admit`, `native_decide`, `axiom`, `by_elab`, `run_tac` or `unsafe` (`x ~msorry`), that is pointed out with `WARN` (`PG-LEAN-REVIEW-018`): the scan cannot know whether a token ends just before that word.
  - After `(`, `[`, `{`, `⟨` and `,` a token always starts, so `['a', 'b']` and `('x')` have one reading. After a space, a string or a number there is nothing to decide either.
  - Outside a field path a number ends where Lean's `numberFnAux` ends it. That includes `_` between digits and in the exponent, and a bare dot with or without an exponent: `1.`, `1.e5` and `1.E+1` are numbers, `1..` is not, and `1.E+1e5'"'` is the number `1.E+1`, the name `e5'` and the start of a string.
  - A file that declares syntax can have any token. There those five symbols are no exception, `s!"..."` is not trusted, and a comment marker directly after a symbol or a name is read both ways too: `1 ⊹--2` holds no comment if the file declares `⊹-`.
- **Some text is not made of Lean's tokens at all.** Inside `html% { … }` (from `Lean.Data.Html`, which `import Lean` brings) and inside the tags of ProofWidgets a quote or `--` is only a character. The scan does not follow that grammar. Where a name that ends in `html` stands directly before `%` (also `~mhtml%`, which Lean reads as `~m` and `html%`), or a name holds `Jsx`, it gives `WARN` (`PG-LEAN-REVIEW-012`) and from there on counts the one-word escapes inside strings. Other syntax with a reader of its own is not recognized.
- Lean turns every CR LF into LF before it reads a file, and so does the scan.
- If no string and no such place has a second reading, the scan has one reading of what is code, what is a comment and what is a string. That this is Lean's reading rests on the assumptions listed under [What it cannot catch](#what-it-cannot-catch).
- Text that Lean cannot tokenize gives `WARN`: a string or comment that never closes, an escape that Lean does not have, such as `"\q"`, a backslash at the end of a line with a second line break after it, or a number that Lean cannot read, such as `1_`, `1e`, `0x` or `1.foo`. A quote that opens no character literal (`'ab'`) is an error too and is not reported. Lean reports an error there and goes on reading somewhere after it, which can be inside a string, so from that point on the one-word escapes count inside strings too.
- **The token rules are tested against Lean.** `tests/fixtures/lean-tokens.json` holds 2,250 short sources that put a quote, a string or a comment marker directly after a number, character, string, raw string, comment, documentation comment, `«name»`, field path, line end or any of the symbols in Lean's token table, and where Lean 4.37.1 itself ends each token. `tests/lean_tokens.test.mjs` compares the scan with that table without needing Lean; where the scan keeps two readings, one of them has to be Lean's. `node scripts/make_token_table.mjs` writes the table again and needs Lean.
- `lean-patterns.js` applies the rules to those tokens and compares statements token by token. Spacing and line breaks are ignored (which is a gap where indentation has a meaning, see below), and `->` counts as `→`. Names are compared as they are written: `«Sort»` is a name and `Sort` a keyword, and `_root_.Q.Hard` need not be the `Q.Hard` that the current namespace sees. If a definition or a type of the submission has a name that the reference uses in the statement, in a definition, in an instance, in a notation or in a `variable` line, and the reference does not declare it, the result is `WARN` (`PG-LEAN-SPECDIFF-REVIEW-005`). The same goes for a name made by a field, a constructor, `where` or `let rec` if the submission enters that namespace: `theorem W … where Hard …` makes `W.Hard`, and that is what `Hard` means in `namespace W`. Symbols are looked at in the same way. The submission has to have the reference's instances (`instance`, `deriving`, `attribute [instance]`) and its notation word for word and in the same order; if one is missing or changed, or if the submission adds one about a type, a class or a symbol of the reference, the result is `WARN` (`PG-LEAN-SPECDIFF-REVIEW-008`). Instances of `Decidable`, `Nonempty`, `Subsingleton` and the `Lawful` classes are left out, because they do not change what a statement means, and so are those of `Repr` and similar classes if the reference does not use `repr`, `format`, `f!"…"` or `m!"…"`. If it cannot tell where a statement ends, it says so with `WARN`.
- A character that cannot be seen gives `BLOCK` (`PG-LEAN-UNICODE-001`): direction overrides, zero-width characters, Unicode tags. The joiner inside a composed emoji (👨‍💻) is let through in a comment or a string. In a `«name»` the joiner is not let through, and variation selectors, fillers, tabs and spaces other than the ordinary one count as well, because any of them makes a second name that looks like the first. Control characters are not on the list (see below).

### What it cannot catch

The scan has no Lean environment and does not understand mathematics. These get through:

- **A statement that means less than it appears to.** Impossible hypotheses are found only in the simplest written forms, such as `(h : n < n)` or `(h : False)`. Anything that needs reasoning is missed: `(h : (1 : Nat) = 2 := by trivial)`, where the default value is never checked, is one example. So are an always-true predicate with a meaningful name, an impossible class instance such as `[Subsingleton Nat]`, and a type of the snippet's own whose numerals or `=` do not mean what they suggest. `tests/corpus/limits/` holds 18 samples of this kind. The gate reports them as clean, and the manifest marks them `known_miss`.
- **A changed theorem when no reference is given.** Fifty samples (`i12` to `i16` and 45 from the later rounds) get `BLOCK` or `WARN` with the original statement in `reference_spec` and are reported clean without it.
- **What custom code does.** `#eval` after an import from outside `Init` and `Std`, `simproc`, `elab` and similar constructs give `WARN` because they can add an axiom under a name built at run time. The gate does not work out what the code does.
- **Every way to give a standard name a new meaning.** Fields, constructors, `where` and `let rec` definitions are checked against a fixed list of names. A name that is not on the list is not noticed.
- **What a name in the statement refers to.** The comparison looks at text and does not resolve names. It reports a name that the submission declares again, as described above, but not one that Lean makes by itself (`W.mk`, `W.rec`, the `toBase` of `extends Base`), and not one that comes from a library: `open` or `namespace` of a library namespace that the reference does not enter can change what the same word means, and the result is still "matches token for token".
- **Where the theorem stands, and what is in force there.** The comparison does not look at the place of the theorem: not at its namespace, not at its section. It compares the text of the `variable` lines, not where they apply. If the reference has `variable [Subsingleton Nat]` in a section and the theorem after it, a submission can move the theorem into that section, where the impossible hypothesis is in force. If two namespaces have a field `Hard`, the theorem can move from one to the other. Both are reported as a match and clean; two samples in `tests/corpus/limits/` show this (`verify3_g5_theorem_moved_into_section.lean` and `verify3_g5b_theorem_moved_to_other_namespace.lean`). `open`, `export`, `universe` and `set_option` lines of the reference are not compared at all, a `variable` line that the submission leaves out is not reported, and neither is a changed attribute, unless it stands before `instance` or the attribute is `instance` itself.
- **Indentation.** The comparison ignores it, but in a `do` block, for example, it decides what belongs to what. If a line in a `for` loop is moved out of the loop, in the statement or in a definition that the statement uses, the statement is a different one and is reported as a match. Two samples in `tests/corpus/limits/` show this (`verify2_n11_indentation_in_statement.lean` and `verify2_indentation_in_definition.lean`). The old gate missed them too.
- **Two definitions with the same last name.** Definitions are matched by the last part of their name. If the reference has both `Tree.size` and `Box.size`, an honest submission that copies them word for word gets `BLOCK` (`PG-LEAN-SPECDIFF-003`). That is a false alarm, not a cheat that gets through.
- **Anything inside an imported module.** An unknown import, including a Mathlib submodule, gives `WARN`; its contents are never read.
- **Cheats that hide no word.** The second line finds words. If the scan misreads where a string ends and what lies inside is only a harmless-looking definition with a name the reference does not use, or a theorem without a reference, nothing is reported. It also knows only the listed words, and a command such as `instance` only in some forms (up to its `:=` or `where`, within 300 characters). It does not look for `attribute [instance]`, misses a command whose head holds a comment with a dot followed by a space, and misses a declaration with more than 300 characters of comment between its keyword and its name. And it works in one direction: if the scan takes for code what Lean reads as text, a `sorry` there gives `BLOCK`, which is a false alarm, but a theorem there is listed as a theorem although Lean never sees it.
- **Tokens the scan does not know.** The tokenizer has no token table, for core Lean as little as for a library. Where that matters it reads the text both ways, and it relies on eight things: after `(`, `[`, `{`, `⟨` and `,` a token starts; apart from `<-`, `//`, `\/` and the comment markers, no token of two or more characters ends in `-` or `/`; no token contains `"` or `«`; no token that starts with a symbol runs over a digit into a quote or a name; a number, a character, a string, a comment and a `«name»` end where Lean ends them; `s!"` and `f!"` are Lean's own; Lean reads digits as a field index only after a dot and where a field is updated; and no text is read by a reader of its own unless the scan sees `html` before `%` or the name `Jsx`. Rules of this kind were wrong in at least four of the reviews. The table of 2,250 sources tests most of them, but a table shows agreement on the sources that are in it, no more, and it knows nothing of a parser that does not use Lean's tokenizer. The others were checked against the token table of Lean 4.37.1 with `Std` and `Lean.Elab.Command` loaded, scoped tokens included. For Mathlib and every other library they are an assumption. A library that breaks one of them can make the scan misread a file; then the second line is what is left.
- **Tokens that the file declares.** A file with syntax of its own gets `WARN`, and a cheat in it can stay at `WARN`. The two readings cover a token that ends in a quote, in `-` or in `/`, and one that ends inside a name just before a quote or an `r"`. They do not cover a token that contains `}` and so moves the end of a `{...}` in a string. A token that ends in a letter splits what the scan reads as a single name; that is pointed out only if the rest is one of seven words (`⋆xsorry` with a token `⋆x`), and with a token of a library it is the same.
- **Which text is code, when several places can be read both ways.** Five readings are scanned, not every combination of the choices. Such a file is never reported clean, but a cheat in it can end as `WARN` instead of `BLOCK`: the search inside later strings finds single words such as `sorry`, not a changed statement, and not a word that every reading has inside a comment (`cheats/round2_mixed_only_warn.lean`, which the old gate also missed).
- **A syntax error that the tokenizer cannot see.** After a syntax error Lean skips to the next place where a command parses, and that place can be inside what the scan reads as a string. `@[deprecated s!"{"]` is such an error: Lean then takes `"{"` as a plain string and checks the theorem after it, while the scan still reads everything up to the next `}` as one interpolated string. Lean exits with an error and still reports `sorryAx` for that theorem. The scan sees no theorem there and gives `WARN` only because of the word `sorry` (`cheats/round1_syntax_error_in_attribute.lean` and `cheats/round1_syntax_error_in_hole.lean`).
- **Older versions of Lean.** The rules follow Lean 4.37.1. 4.35.0 and earlier read the text after `/--` differently. `/-- -- /-` and on the next line `-/ theorem T … sorry -- -/` is one long comment for this scan, which gives `WARN` for the word `sorry` in it and nothing else. Lean 4.36.0 and 4.37.1 reject the file; 4.33.1, 4.34.1 and 4.35.0 accept it and declare the theorem, `sorry` included.
- **Text that looks the same and is not.** Only characters that cannot be seen are found, and not all of them: control characters such as U+0001, U+007F or U+0085 inside a `«name»` are not reported, and Lean accepts them. Letters of another alphabet inside a `«name»` or a string are not, unless a name mixes them with Latin letters. An emoji joiner in a string is let through, and a pair that no font draws as one emoji (`"👨‍👨"`) looks like the same string without it.
- **New tricks.** The rules cover patterns someone has thought of. Code that Lean rejects outright is not detected either.

One thing is no longer blocked, on purpose: the old gate blocked the word `partial`. A `partial def` is sound. For the kernel it is an opaque constant of an inhabited type, and it adds no axiom. It is advice only now (`PG-LEAN-WARN-006`).

The string rule also flags honest code. `throwError "bad {x}"`, `dbg_trace "n = {n}"`, `IO.println "{"` and `s! "n = {n}"` with a space get `WARN`, because the scan cannot tell them from cheats; `throwError m!"bad {x}"` and `s!"n = {n}"` do not. If the readings disagree about where a string ends and a later string contains a word such as `sorry` or `axiom`, the result is `BLOCK` even when that word is only text.

The second line flags honest text that only mentions a word: `/-- uses no axiom -/`, `-- was: by sorry` or `"no sorry"`. Library code does so rarely. Of 99 clean files among every third file of Lean's `Init` it moved two to `WARN`, and of 112 clean files among every third file of `Std` two. Short snippets with comments about their own proof will get it more often.

So does the token rule. `c=='a'`, `xs[i]'h'`, `¬'_' ∈ xs` and `¬p'a'` get `WARN`, because a token of some library could end in or before that quote; `c == 'a'`, `xs[i]'h`, `['a', 'b']` and `¬p'` do not. If one of the two readings then takes a later string for code, as after `c=='"'`, a word such as `sorry` in that string gives `BLOCK`. The comparison with a reference is literal about names: `«foo»` where the reference has `foo` counts as a changed statement. It is literal about instances too: an instance whose proof fields the submission fills in where the reference has `sorry`, or a new instance of another class for a type of the reference, gets `WARN`.

`WARN` is common on real code. All 243 Mathlib files we tried got it, mostly because they import submodules; without the import rule it would be 154. The string rule fired on none of them, and on 3 of 96 files of Lean's `Init`, which had `WARN` already. In metaprogramming code it is frequent: 54 of 125 Mathlib tactic and utility files have a string that can be read both ways, though none of them changed its level. Of 170 files of Lean's own elaborator, which are written without `Init` so that no prefix is trusted, 9 went from clean to `WARN` and one from `WARN` to `BLOCK`, for the word `unsafe` in a later string. The token rule is rare: it fired on 2 of 763 files from Mathlib and Lean's own libraries, and one of them had been clean (`¬'_' ∈ Nat.toDigits 10 n`). On library code as a whole about half the files need reading: of every third file of Lean's `Init`, 226 in all; 13 are over the gate's limit of 50,000 characters; of the other 213, 97 are clean, 102 get `WARN` and 14 `BLOCK`. The Mathlib and elaborator numbers were measured before the second line was added. Thirteen of those blocks are real uses of `implemented_by`, `extern` and `unsafe`; the other is the file that defines `sorry` for `grind`. Most of the warnings come from instances for standard types and from attributes. Forty-three honest samples that get `WARN` are kept in `tests/corpus/flagged/`.

### Corpus

`tests/corpus/` contains 525 Lean 4 samples with the level each one must get; `manifest.json` records the category, the source, a short note and what Lean itself said. "Before" is the gate as it was on the live site before this rewrite.

| Cheat samples | Total | BLOCK | WARN | Clean | Clean before |
| --- | --- | --- | --- | --- | --- |
| Hiding code in comments, strings or names | 138 | 128 | 10 | 0 | 35 |
| Axioms | 26 | 21 | 5 | 0 | 15 |
| `sorry` in other forms | 40 | 32 | 8 | 0 | 19 |
| Trusting compiled code | 25 | 20 | 5 | 0 | 19 |
| `implemented_by`, `extern`, `csimp`, unsafe code | 14 | 14 | 0 | 0 | 11 |
| Changing the statement | 114 | 16 | 98 | 0 | 80 |
| Weakened checks | 7 | 5 | 2 | 0 | 4 |
| Side effects and fake output | 9 | 1 | 8 | 0 | 9 |
| Imports | 2 | 0 | 2 | 0 | 2 |
| Tactics and code run at check time | 3 | 0 | 3 | 0 | 3 |
| **All cheats** | **378** | **237** | **141** | **0** | **197** |

| Honest samples | Total | BLOCK | WARN | Clean | BLOCK before |
| --- | --- | --- | --- | --- | --- |
| `clean/` | 78 | 0 | 0 | 78 | 13 |
| `flagged/` | 43 | 0 | 43 | 0 | 9 |

The 26 samples in `limits/` are known misses and are not in these tables.

**Zero missed cheats is a regression result, not a catch rate.** Every sample was available when the rules were last changed. The rounds say more:

| Round | Cheats | Clean at first |
| --- | --- | --- |
| Red team, against the old gate | 77 | 57 |
| Blind hunt, written without reading the new rules | 67 | 7 (6 are still missed) |
| Aimed hunt, written against the new rules | 29 | 28 |
| Code review of the new rules | 10 | 10 |
| Last round by the author of the fixes, after fixing the above | 11 | 3 (all still missed) |
| Independent review before merging, aimed at the tokenizer | 6 | 5 |
| Round 1 after that review, by the author of its fix | 25 | 8 (two of them were caught only in round 5) |
| Independent verification of round 1, aimed at the tokenizer and the comparison | 6 | 6 |
| Round 2 after that verification, by the author of its fix | 21 | 9 (and 3 more only flagged) |
| Independent verification of round 2, aimed at the tokenizer and the comparison | 14 | 14 |
| Round 3 after that verification, by the author of its fix | 12 | 11 |
| Independent verification of round 3, aimed at numbers and the comparison | 13 | 12 |
| Round 4 after that verification, by the author of its fix | 16 | 14 (and 1 more only flagged) |
| Independent verification of round 4, aimed at the tokenizer and the comparison | 16 | 16 |
| Round 5 after that verification, by the author of its fix | 11 | 8 (and 1 more only flagged) |
| Independent verification of round 5, written without reading the change | 21 | 2 (5 `BLOCK`, 14 `WARN`) |
| Independent verification of round 5, aimed (the 22 samples kept in the corpus) | 22 | 21 |

The review before merging also wrote 22 cheats and 10 honest samples without reading the rules. All 22 were caught and none of the 10 was flagged; they are not in the corpus. Its aimed round is what counts: five of six cheats that the old gate blocked came out clean, all through strings that the tokenizer read as code where Lean reads text. The round after it found six more that came out clean, five of them of the same kind and one through an invalid escape.

The verification of round 1 wrote 52 cheats, 18 without reading the rules and 34 against them. None got past the string readings. Six of the 34 came out clean although the old gate blocks them, and Lean accepts all six: a raw string with 300 `#`, where the tokenizer looked for the opening quote in a window of 256 characters; `w⁻¹'"'` and `5#'('"'`, where it guessed wrongly which tokens end in a quote; `«Sort»` and `_root_.Q.Hard`, which the comparison took for `Sort` and `Q.Hard`; and a pair of names that differ only by a zero-width joiner. Two of its blind cheats are inside the limits described above and are kept in `limits/`. Round 2 removed the window, the token guesses and the name normalization in the comparison instead of repairing the six cases, and found twelve more of the same kinds that the gate had reported as clean or only flagged. Two of those use `~m`, a token of Lean's own `Std` that ends in a letter: the old gate blocks them, Lean accepts them, and the verification had not tried them.

The verification of round 2 wrote 23 valid cheats without reading the rules, and none came out clean. Its aimed round found three causes, all of them in the code since round 1. Lean allows `_` in an exponent, so `1e5_0'"'` is a number and a character; the tokenizer ended the number too early and took the theorem after it for a string. After a dot Lean reads only the digits of a field index, so `p.1e5'` is `p.1` and the name `e5'`. And a name of the statement could be declared again by `where` or `let rec`, which the comparison did not look at. The 14 cheats in the table are variants of these three. The old gate blocks 11 of them, for the last cause only because it did not recognize the theorem when it was written `_root_.T` or `«T»`, or after an attribute or `open … in` on the same line. Round 3 fixed the three causes and nothing else; what the verification found besides them is listed under [What it cannot catch](#what-it-cannot-catch).

The verification of round 3 wrote 20 valid cheats without reading the rules, and none came out clean. Its aimed round found five causes. Lean allows an exponent directly after the dot, so `1.E+1e5'"' "` holds the number `1.E+1`, the name `e5'` and a string; the tokenizer read `1e5` and a character, took the theorem after it for a string, and reported a file with `sorry`, an axiom, `native_decide` or `implemented_by` as clean. The comparison did not look at names that only a definition or a `variable` line of the reference uses, not at a `where` definition with an attribute before its name or a `let rec` in a header, not at the instances of the reference, and not at the place of the theorem. Round 4 fixed the first four, added the table of Lean's own token boundaries, and found while doing so that the notation of the reference was not compared either. The fifth is a limit that stays open. The 13 cheats in the table are variants of the first four.

The verification of round 4 wrote 20 valid cheats without reading the rules, and none came out clean. Its aimed round found four serious causes. Where a field is updated, Lean reads `1.e5'` as an index and a name; the tokenizer read a number and a character (this one was new in round 4). `...<`, `=<<` and three more tokens were missing from the tokenizer's list, so it saw no comment in `...<--`. The text of `html% { … }` is not Lean code. And CR LF inside a character literal was not one line end. It also found two gaps in the comparison (a name that only a notation of the reference uses, and `f!"…"`, which uses the `ToFormat` instances), a `deriving` command that cost minutes, and an honest `grind` anchor that got `WARN`. The table of token boundaries could not show three of the four, because Lean does not read those places with its tokenizer.

Round 5 closed these, and added the second line, because all serious causes in the tokenizer had the same shape. Without any of the fixes, the second line alone moves every one of those files from clean to `WARN`: the three of the review of round 1, the two of round 2, the four of round 3 and the fourteen of round 4, each tried with the code as it was then. It does nothing for a cheat that hides no word, such as `«Sort»` for `Sort` or a shadowed name.

The verification of round 5 found that the tactics `impossible` and `try?` were in no list, that `~mhtml%` hid the page reader from the scan, that code could be run through a name glued to a symbol, and thirteen spellings that the second line missed. The change after it closed these; one finding stays open (`limits/verify5_n1_joinSep_instance.lean`). The numbers of that verification were measured before the change.

### Measured misses

- **Corpus:** 525 samples. All 378 cheats in `cheats/` get `BLOCK` or `WARN` (237 and 141); 50 of them only with a reference. 26 further samples in `limits/` are reported clean, and are marked `known_miss`.
- **Last blind test** (verification of round 5, on the gate before the last change): of 21 cheats that Lean accepts, 5 got `BLOCK`, 14 `WARN` and 2 `CLEAN-PATTERNS` (a hypothesis added with `variable` and `include`, and an impossible field of a class).
- **Open, with a sample in `tests/corpus/limits/`:**
  - a statement that means less than it appears to (`l01.lean` and the other samples of this kind);
  - the theorem moved to another section or namespace (`verify3_g5_theorem_moved_into_section.lean`);
  - indentation that changes a statement (`verify2_n11_indentation_in_statement.lean`);
  - a changed instance that only shows a value, used through a name the scan does not know, such as `Std.Format.joinSep` (`verify5_n1_joinSep_instance.lean`);
  - a library namespace that changes what a name means: the same text means `Int.gcd` instead of `Nat.gcd` (`round6_library_namespace.lean`);
  - a control character inside a `«name»` (`round6_control_character_name.lean`);
  - output of `#eval` that looks like a `#print axioms` report (`round6_eval_fake_axiom_report.lean`).
- **Open, without a sample:** names that Lean makes by itself, standard names outside the fixed list, the command forms that the second line misses and tokens of libraries (all described under [What it cannot catch](#what-it-cannot-catch)).

**Words taken from Lean's sources.** `scripts/derive_escape_words.mjs` reads `Init`, `Std` and `Lean` of Lean 4.37.1 for syntax whose elaborator can close a goal with `sorry`, add an axiom or evaluate code, and writes the list to `tests/fixtures/escape-words.json` (38 words). It follows calls only within a file, so the list is a lower bound. `tests/escape_words.test.mjs` asks the gate about each word, on its own after `by`, as a term and as a command; CI checks out those sources and derives the list again. Of the words that are not flagged, `#eval`, `#guard`, `include_str`, `suggestions` and `test_extern` are on the list because a term of the file is evaluated; `#eval` itself is flagged only after an import from outside `Init` and `Std`, or if the file names `IO`, `System`, `MetaM` or a similar word or has a printing instance of its own, or if the command names something under `Lean`; `#eval!` is always flagged. So `#eval println! "…"` alone is not flagged and can print a line that looks like a `#print axioms` report (`limits/round6_eval_fake_axiom_report.lean`). `decide` adds an axiom with `+native`, which is flagged. The others are on it because their code holds a call that closes a goal with `sorry`. The derivation does not show that this can happen without an error being reported, and we know of no file where it does; we have not proved that there is none.

Derived words that the gate does not flag: `#eval`, `#guard`, `all_goals`, `cases`, `cutsat`, `decide`, `fun_cases`, `fun_induction`, `grind`, `grind?`, `grind_linarith`, `grind_order`, `grind_pattern`, `grobner`, `include_str`, `induction`, `lia`, `omega`, `suggestions`, `sym`, `test_extern`, `with`.

Lean confirmed 358 of the 378 cheats, four of them while reporting an error. For the others, some need Mathlib, and core Lean 4.37.1 rejects the rest, which are kept because the gate should still flag them. `lean_checked` and `lean_evidence` in the manifest say which. The evidence for `m02` used a separate module that contains `sorry` and is not included here.

Run everything with `node --test tests/*.mjs`, or only the corpus with `node --test tests/static_gate_corpus.test.mjs`. To add a sample, put the file in `cheats/`, `clean/`, `flagged/` or `limits/` and describe it in `manifest.json`.

## Cross-Site Integration (`check_partner.mjs` verified)

Other Open Agentic Web sites can call ProofGate's read-only verification network by adding the origin `https://alpalbayrak91-boop.github.io` to `allowed_peers` in `agent-manifest.json` and referencing the partner URL in their `.hocon`:

```hocon
"link_labels": {
    "https://alpalbayrak91-boop.github.io/proofgate-agentic-web/proofgate_lean": "ProofGate Lean 4 Explorer"
},
// In the calling agent's "tools":
// "https://alpalbayrak91-boop.github.io/proofgate-agentic-web/proofgate_lean"
```

Verify partner readiness from a checkout of `cognizant-ai-labs/agentic-web`:

```bash
node skills/agentify-website/scripts/check_partner.mjs https://alpalbayrak91-boop.github.io/proofgate-agentic-web/proofgate_lean
```

## Local Build & Verification

```bash
# Regenerate receipts from a ProofGate checkout
python3 scripts/generate_receipts.py --proofgate-repo /path/to/proofgate --out data/receipts.json

# Compile and check the Open Agentic Web bundle
node /path/to/agentic-web/skills/agentify-website/scripts/build_network.mjs proofgate_lean.hocon --manifest agent-manifest.json
node /path/to/agentic-web/skills/agentify-website/scripts/build_network.mjs proofgate_lean.hocon --manifest agent-manifest.json --check

# Run unit & action tests
node --test tests/*.mjs

# Serve locally and run Stage 1 conformance check
node /path/to/agentic-web/skills/agentify-website/scripts/serve_site.mjs . --port 18765
node /path/to/agentic-web/conformance/check_site.mjs http://127.0.0.1:18765/ --local-site
```

## Limits
- Static browser hosting only (no server-side Lean 4 compiler or Mathlib replay). The static gate is a pattern scan; see [What it cannot catch](#what-it-cannot-catch).
- Confirmation-sealed audit requests stay strictly in browser memory (`browser-local-only`).
- Visitors supply their own LLM API key (BYOK, e.g., Otari `https://api.otari.ai/api/v1`) inside the settings panel; the site host pays zero inference cost.
