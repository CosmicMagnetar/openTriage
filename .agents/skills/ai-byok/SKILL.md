---
name: ai-byok
description: Change the bring-your-own-key AI features (key storage, providers, reports on repos, issues and pull requests). Use when adding a provider, changing the model, or changing what a report reads or returns.
---

# AI with the user's own key

## Where
- `backend-ts/src/lib/ai/byok.ts`: AES-256-GCM key encryption (secret: `AI_KEY_SECRET`, else derived from `JWT_SECRET`), `user_ai_keys` table, `validKey` per provider, `DEFAULT_MODEL`.
- `lib/ai/callModel.ts`: one request per provider.
  - **Anthropic** uses the official `@anthropic-ai/sdk` with `claude-opus-5-5`, explicit `output_config.effort: "medium"`, and server-side refusal fallback (`betas: ["server-side-fallback-2026-07-01"]`, `fallbacks: "default"`). It handles `stop_reason` `refusal` and `max_tokens`, and maps typed SDK errors to readable messages.
  - **OpenRouter / OpenAI** use their chat-completions endpoints.
- `lib/analysis/` (tested in `__tests__/lib/analysis.test.ts`):
  - `select.ts` ranks files without AI and skips secrets, lockfiles, binaries and generated files. It holds the file and character limits.
  - `prompt.ts` has the two prompts (pick more files, write the report) and their JSON schemas.
  - `verify.ts` finds each quote in the source that was read. Line numbers come from there, never from the model.
  - `run.ts` does the reads and model calls. `jobs.ts` keeps one run per person.
- `lib/ai/text.ts`: `quoteUntrusted` and `firstJson`, shared by reports and Quick Fix.
- Routes:
  - `GET/PUT/DELETE /api/me/ai-key` (never returns the key, only `last4`).
  - `POST /api/ai/analysis` with `{repo, kind: "repo"|"issue"|"pr", number?, fresh?, check?}`. 200 report, 202 still working (ask again with `check`), 410 run lost, 412 no key, 429 another report is running.
- UI: `DeepAnalysis.jsx` in Repo lens and in issue and PR panels. `AiKeySettings` (`aiAnalysis.jsx`) is in Settings `#ai`.

## Rules
- **Nothing depends on AI.** Every AI feature has a no-key path that says where to add a key.
- **The key never leaves the server unencrypted** and is used only for that user's requests. Don't log it, and don't put it in cache keys.
- **Cache per user, commit and model.** Never share a report between users: the reader picks the model, and an OpenRouter preset can carry instructions, so one user could plant text for others.
- **No claim without a quote.** Findings whose quoted code is not in the files that were read are dropped, and the page says how many.
- **Repo text is untrusted.** Wrap it in the random boundary blocks from `prompt.ts`. The model gets no tools, and reports are never posted to GitHub.
- **Read the Claude API skill before changing Anthropic calls.** Model IDs, thinking/effort rules and fallbacks change between models: Opus 5.5 rejects disabled thinking and has default effort `medium`.

## Traps
- The SDK is imported lazily inside `callModel`, so Jest and routes that never call Claude don't load it.
- **There is no shared server key.** The old operator-funded path (`ALLOW_SPONSORED_AI`, `OPENROUTER_API_KEY`) and the Python AI engine are gone. Don't add a fallback key; ask for the user's own.
- Don't store keys in browser localStorage. An old settings panel did.
- **Never answer 401 for a rejected AI key.** The frontend signs the user out on any 401. Use 400.
- **The default stays `claude-opus-5-5`.** Opus 5.6 needs 30-day data retention, which some users' organizations don't allow. Users can set another model.
- **Split fake secrets in tests** (`'BEGIN RSA ' + 'PRIVATE KEY'`). `scripts/check-repository.mjs` fails CI on anything that looks like a real one.
