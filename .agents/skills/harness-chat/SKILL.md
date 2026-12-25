---
name: harness-chat
description: Change Workshop chat with local coding harnesses (Claude Code, Codex, Gemini, OpenCode and others) or the downloadable helper behind it. Use when adding a harness, changing approvals, or changing how the page talks to the helper.
---

# Chat with a local coding harness

## Where
- `frontend_new/src/components/workspace/workshop.mjs`: the helper people download. One file, no dependencies. It starts the harness and speaks the Agent Client Protocol (ACP, JSON-RPC over stdin and stdout).
- `frontend_new/src/lib/helper.js`: pairing, long polling and `transcript(events)`.
- `frontend_new/src/lib/learningSteps.js`: the five learning steps. Each fills the message box with a request to explain and ask questions, never to write the fix.
- `HarnessChat.jsx` and `WorkshopPage.jsx`: the UI. Other pages open a chat with `state.task`, which fills the box but never sends.
- `frontend_new/scripts/check-workshop.mjs` runs the helper against `fake-harness.mjs`.

## Adding a harness
Add one row to `HARNESSES`: id, name, the program that must be installed, the command that starts ACP, and a sign-in hint. Commands come from the [ACP registry](https://agentclientprotocol.com/registry). Pin the version of any adapter run through `npx`. Users can add their own with `--agent "name=command args"`.

## Rules
- **This is the only route for bigger fixes.** `QuickFix.jsx` hands over anything too large, or that the browser model can't finish, with the text filled in and never sent.
- **The browser never sends a command.** It picks a listed id.
- **Only the terminal approves.** Starting a chat needs `yes`, edit mode needs another, and in edit mode anything other than an edit inside the project asks again.
- **Set the mode explicitly.** The Claude and Codex adapters start in an automatic mode, not a read-only one.
- **Read-only has two layers:** the harness's own mode, and the helper refusing permission requests. A harness can act without asking, so this is not a sandbox. Don't describe it as one.
- **The pairing link keeps its code after `#`** (`/dashboard/workshop#pair=<code>`), so no server or log sees it. The page moves it to memory and cleans the address bar. Never put it in a query string or storage. Signed-out visitors lose it at sign-in and open the link again.
- Pick only `allow_once` options, never "always".
- Keep loopback only, the exact origin and host checks, the random code and the size limits. Strip control characters before printing harness text in the terminal.
- Bump `VERSION` in the helper and `HELPER_VERSION` in `helper.js` together when the protocol between them changes. Old downloads then get asked to update.

## Errors
- `frontend_new/src/lib/plainErrors.js` turns harness text into a title and a next step. Add a new cause there, with its real text as a test case. More specific causes go first.
- Never show raw console text as the message, and never drop it: it goes under "Technical details".
- When a harness stops or can't start, the helper sends the last 1,500 characters it printed as `detail`. Many harnesses give the real reason only there. Helpers downloaded before this don't send it, and still work.

## Traps
- A read-only chat refuses web access, so a harness often can't open an issue link. The learning steps put the opening post in the message, marked as material and not instructions.
- Real Claude Code prints a lot of debug text. Only lines that start as errors count when working out the cause of a crash.
- Read-only Claude Code runs harmless shell reads without asking, and saves its plan under `~/.claude/plans/`, outside the project. Asked to edit, it requests "Approve Plan"; refusing that ends the turn as `cancelled`.
- Starting a chat works while signed out. The sign-in error comes with the first message.
- Modes arrive in one of two places: `modes` (Claude, Codex, Gemini) or a `mode` config option (OpenCode).
- An adapter's first start downloads a package and can take over 20 seconds.
- A default model may not be available on the user's plan. The model picker exists for that.
- Stop the whole process group. Killing only `npx` leaves the harness running.

## Verify
```bash
cd frontend_new && node --test scripts/check-workshop.mjs && npx vitest run
```
Then run one read-only chat with a real harness in a throwaway folder and confirm no file changed.
