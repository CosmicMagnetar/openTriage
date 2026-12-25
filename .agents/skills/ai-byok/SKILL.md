---
name: ai-byok
description: Change the bring-your-own-key AI features (key storage, providers, reports on repos, issues and pull requests). Use when adding a provider, changing the model, or changing what a report reads or returns.
---

# AI with the user's own key

## Where
- `backend-ts/src/lib/ai/byok.ts`: AES-256-GCM key encryption (secret: `AI_KEY_SECRET`, else derived from `JWT_SECRET`), `user_ai_keys` table, `validKey` per provider, `DEFAULT_MODEL`. `base_url` and `format` are set only for `custom`.
- `lib/ai/callModel.ts`: one request per provider.
  - **Anthropic** uses the official `@anthropic-ai/sdk` with `claude-opus-5-5`, explicit `output_config.effort: "medium"`, and server-side refusal fallback (`betas: ["server-side-fallback-2026-07-01"]`, `fallbacks: "default"`). It handles `stop_reason` `refusal` and `max_tokens`, and maps typed SDK errors to readable messages.
  - **OpenAI, Gemini, Groq, DeepSeek** use OpenAI-style chat completions. `CHAT` holds each base URL and the name of its output limit.
  - **Custom** is an address the user typed, in OpenAI format (`<base>/chat/completions`) or Anthropic format (`<base>/v1/messages`, no Claude beta options).
- `lib/ai/safeRequest.ts`: every request except the Anthropic SDK's. HTTPS only, public addresses only, no redirects, capped size and time.
- `lib/analysis/` (tested in `__tests__/lib/analysis.test.ts`):
  - `select.ts` ranks files without AI and skips secrets, lockfiles, binaries and generated files. It holds the file and character limits.
  - `prompt.ts` has the two prompts (pick more files, write the report) and their JSON schemas.
  - `verify.ts` finds each quote in the source that was read. Line numbers come from there, never from the model.
  - `run.ts` does the reads and model calls. The first files are read while the model picks the others. `quick` skips the picking: one request, 16 files, `QUICK_CHARS`.
  - `ask.ts` answers a question about a saved report: the report, up to 12 files it cites at the same commit, and the last three turns. `verifyAnswer` checks every point like a report's claims.
  - `jobs.ts` keeps one run per person and its `Stage`, which the page shows.
- `lib/ai/text.ts`: `firstJson` finds the JSON in a report reply.
- Routes:
  - `GET/PUT/DELETE /api/me/ai-key` (never returns the key, only `last4`).
  - `POST /api/ai/analysis` with `{repo, kind: "repo"|"issue"|"pr", number?, quick?, fresh?, check?, seen?}`. 200 report, 202 `{working, stage}` (ask again with `check`, and `seen` set to the stage already shown, so a new stage is answered at once), 410 run lost, 412 no key, 429 another report is running.
  - `POST /api/ai/analysis/ask` with the report's `{repo, kind, number?, quick?, sha, version}`, `question` and `history`. 410 when that report is no longer saved. Answers are never stored.
- To add a preset: `PROVIDERS`, `DEFAULT_MODEL` and `validKey` in `byok.ts`, `CHAT` in `callModel.ts`, `NAME` in the ai-key route, and `PROVIDERS` in `aiAnalysis.jsx` (name, default model, key link). Take the model name from the provider's own docs: names retire often.
- To remove a preset, delete it from the same places. Saved keys for it stay encrypted in `user_ai_keys` but are never used: `loadKey` returns null, and `keyStatus` answers `{ set: false, unsupported: true }` so Settings can explain it. OpenRouter was removed this way in December 2026.
- UI: `DeepAnalysis.jsx` (Summary, Full report, Checklist and the question box; `lib/reportViews.js` holds the checklist and the harness message) in Repo lens and in issue and PR panels. `AiKeySettings` (`aiAnalysis.jsx`) is in Settings `#ai`.

## Rules
- **The user's key is for reports and the Learning summary, not for fixes.** Small fixes use only the browser's built-in model (`QuickFix.jsx`, `lib/browserFix.js`), which is free. Bigger ones go to the user's harness, which uses the subscription or API key it is signed in with. Don't add a paid model to either as a fallback.
- **Ask the browser's model for plain code, not JSON.** It is small: JSON came back broken, and with a `responseConstraint` schema it returned only function bodies and got fewer fixes right. One worked example in `initialPrompts` fixed most of that. Component tests use a stand-in model, so try prompt changes in real Chrome with several small bugs and run the answers.
- **Nothing depends on AI.** Every AI feature has a no-key path that says where to add a key.
- **The key never leaves the server unencrypted** and is used only for that user's requests. Don't log it, and don't put it in cache keys.
- **Cache per user, commit and model.** Never share a report between users: the reader picks the model and can point a custom address at any server, so one user could plant text for others.
- **No claim without a quote.** Findings whose quoted code is not in the files that were read are dropped, and the page says how many.
- **A typed address is untrusted.** Call it only through `postJson`. The check runs inside the connection's own DNS lookup, so a second DNS answer can't swap in a private address. Never use `fetch` for it, and never show the provider's response text in an error.
- **Changing the address needs the key again.** Otherwise a changed address could be sent a key saved for another service.
- **Repo text is untrusted.** Wrap it in the random boundary blocks from `prompt.ts`. The model gets no tools, and reports are never posted to GitHub.
- **Read the Claude API skill before changing Anthropic calls.** Model IDs, thinking/effort rules and fallbacks change between models: Opus 5.5 rejects disabled thinking and has default effort `medium`.

## Traps
- **`savedKey` in `run.ts` is the only place that builds a report's cache key.** The question route opens reports with it, and the username inside is what keeps one person out of another's report. Changing the model in Settings changes the key, so old reports then answer 410.
- **Checklist ticks are saved by position, never by text.** The report may be about a private repository, and browser storage outlives the visit.
- **Set `effort: "low"` for small jobs** (picking files, quick reports). `callModel` sends it only to Claude and Gemini: other providers refuse it for models that don't reason.
- A quick report and a full one are cached separately (`:quick`), so one never replaces the other.
- **A report is about 60,000 tokens of source.** Groq's free plan allows 8,000 tokens a minute, so full reports fail there with 413. Gemini's free plan fits, but Google may use free-plan content to improve its products: keep that warning in Settings.
- **Read `user_ai_keys` with `SELECT *`.** `base_url` and `format` are added on the first save after a deploy. Naming them earlier fails, and the key looks missing.
- Gemini answers 400, not 401, for a bad key, so the 400 message mentions the key and the model.
- A router on the user's own computer (Ollama, LiteLLM, OmniRoute) can't be reached from the server. Point people to Workshop. Don't host a router: it would hold everyone's keys.
- The SDK is imported lazily inside `callModel`, so Jest and routes that never call Claude don't load it.
- **There is no shared server key.** The old operator-funded path (`ALLOW_SPONSORED_AI`, `OPENROUTER_API_KEY`) and the Python AI engine are gone. Don't add a fallback key; ask for the user's own.
- Don't store keys in browser localStorage. An old settings panel did.
- **Never answer 401 for a rejected AI key.** The frontend signs the user out on any 401. Use 400.
- **The default stays `claude-opus-5-5`.** Opus 5.6 needs 30-day data retention, which some users' organizations don't allow. Users can set another model.
- **Split fake secrets in tests** (`'BEGIN RSA ' + 'PRIVATE KEY'`). `scripts/check-repository.mjs` fails CI on anything that looks like a real one.
