---
name: workspace-ui
description: Add or change a workspace screen in frontend_new so it matches the existing design and never shows needless loading. Use for any new page, panel, tab or widget.
---

# Workspace UI

The UI must stay consistent and uncluttered. Every new screen reuses what exists.

## Adding a page
1. Create `frontend_new/src/components/workspace/<Name>Page.jsx`.
2. Register it lazily in `WorkspaceLayout.jsx` with `lazyRetry(loaders.<name>)` and wrap it like the others (`PageBoundary`, `PageFallback` from `PageShell.jsx`).
3. Add it to `NAV` in `nav.js` under the right role (`contributor` / `maintainer`) with an icon from `lucide-react` and a hue from `HUES`. Nav is shared by the sidebar, ⌘K palette, page headers and Settings → Sidebar.

## Building blocks (`ui.jsx`)
- Layout and motion: `Stagger`, `StaggerItem`, `Ambient`, `useMotionOn` (respects reduced motion).
- Status: `Dot`, `Pulse`, `Tag`, `Baton`, and the shared maps `STATE`, `AVAILABILITY`, `VERDICT`, `RESPONSIVENESS`, `ACTION`, `CHECKS`, `REVIEW`.
- Inputs: `Button`, `Input`, `Textarea`, `Kbd`.
- Numbers: `LiveNumber`, `CountUp`.
- Colours and radius come from `theme.css` tokens (`--panel`, `--line`, `--text-2`, `--accent`, `--radius`, …). Never hard-code a new colour.

## Data
- Use `useQuery(key, fetcher, { staleMs })` from `src/lib/query.js`. It returns cached data instantly and refreshes in the background.
- Show a skeleton **only** when there is no cached data at all. Never replace visible data with a spinner.
- Errors from `workApi` carry `status`, not axios's `response`. Check `err.status === 404` to tell "private" or "not found" from "try again".
- Read `error` as well as `data`. A widget that returns `null` when data is missing hides failures, and a `0` for something never loaded reads as "all clear": show `ErrorLine`, or pass `null` to `Stat` for a dash.

## Keep it uncluttered
- One primary action per row or card. Secondary details behind a click or hover.
- Lists default to the top few items with "show all".
- Check every new screen at desktop and phone width before the PR.

## Say only what is true
- **Issues before questions.** Setup questions (goals, welcome) stay closed or sit below real issues. Exception: a maintainer with an empty queue sees setup first.
- **No unproven claims.** The landing tour lives in `components/landingDemo.jsx`; show only shipped features and no invented results. `issuesFirst.test.jsx` checks it.
- **Query keys must be unique** in `workApi.js` `keys`: a repeated name silently replaces the first one, and two pages then share the wrong cached data. `cacheKeys.test.js` checks it.
- **Changed what a query key holds? Give it a new name.** Browsers keep saved data across releases, so reusing an old name feeds old-shaped data to the new page. It crashes before it can refresh, and reloading doesn't help (`repoContext.test.jsx`).
- **New stored data about a person?** Update `PrivacyPage.jsx` and `backend-ts/src/lib/account/delete.ts` in the same PR.
- **Browser storage keys start with `ot:`**, so account deletion can clear them without touching other apps on localhost.
