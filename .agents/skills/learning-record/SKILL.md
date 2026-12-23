---
name: learning-record
description: Change the private Learning page (areas worked in, what reviewers asked for, whether it came up less, notes, optional AI summary). Use when editing the word rules, the comparison over time, or what is stored.
---

# Learning record

## Where
- `backend-ts/src/lib/learning/`
  - `rules.ts`: pure. Areas, themes, trend, the combined record, and note checks. No I/O.
  - `fetch.ts`: latest 60 pull requests with files, reviews and the first comment of each thread.
  - `store.ts`: the `learning_notes` table. `summary.ts`: prompt and answer check for the optional AI summary.
- Routes: `GET /api/learning`, `PUT /api/learning/note`, `POST /api/learning/summary` (412 no key, 422 nothing to read).
- UI: `LearningPage.jsx` (contributor, Grow).

## Rules
- **Say what happened, not what someone learned.** "Came up less" is a count. What was learned is the person's own note.
- **No XP, badges, streaks or sharing** from anything here. It never appears on the public profile.
- **Only people count in the trend.** Bot code comments are shown apart. Bot review texts are dropped: they are summaries or notices such as "unable to review", not requests.
- **No verdict on thin evidence:** at least 3 reviewed pull requests on each side and 2 mentions. Below that, say how many are missing.
- **A person's theme always wins** over the word rules. Unclear comments stay "Unsorted"; don't force a guess.
- **Works without AI.** The summary never receives the note, is not stored, and drops points whose quote is not in the comments.

## Changing the word rules
The first match in `RULES` wins, so specific themes come first. Add a case to `evals/evals.json` for every change, then `npx jest skills`.

## Traps
- **Link addresses count as words** unless removed: `docs.astro.build` once put half of a project's comments under "Docs". `ownWords()` strips links, code blocks and quoted replies.
- **"scope" alone means variable scope** more often than pull request scope, and "I tested this" is not a request for tests.
- **Notes are read from the primary database, not the replica.** A replica up to 60 s behind could show an old note, and the next save would bring it back.
- **A failed notes read must be an error**, never an empty record: an empty box invites overwriting the real note.
- A note and its theme corrections share one row. Send both on every save.
- The query reads at most 100 files per pull request; the page says when more were changed.
