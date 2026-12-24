# OpenTriage

**Find an open issue you can take. See who needs a review. Get one useful thing done today.**

[Open the app](https://open-triage.vercel.app) · [Contribute](#contributing) · [Self-host](PRODUCTION.md) · [Report a security issue](.github/SECURITY.md) · [MIT license](LICENSE)

![OpenTriage workspace preview](frontend_new/public/dashboard-preview.png)

## Two workspaces, one contribution

| When you want to… | Start here |
| --- | --- |
| Find a first issue | **Find work** recommends projects and issues using GitHub activity and your goals. Search by language, label or repository. |
| Avoid duplicating work | **Issue detail** shows claims, overlap and pickup advice. Check with the maintainer when ownership is unclear. |
| Understand the code | **Repo lens** maps the project, setup instructions and likely starting points. With your own AI key, a report explains the architecture, risks and test gaps from the source, with links to the lines it quotes. |
| Enter a contest | Under **Opportunities → Contests**, filter open-source Devpost listings by tags or prize, track deadlines and copy a team invite. Register and submit with the organizer. Record progress and team notes under My programs. |
| Run a challenge | In the maintainer **Workshop**, draft a GitHub issue with a UTC deadline, eligibility rules and tests. Review and publish it on GitHub, then apply the `opentriage-challenge` label for discovery. |
| Plan an issue or review a pull request | Open the item and run the AI report. It lists relevant files, a likely cause or what could break, and tests to write. Nothing is posted to GitHub. |
| Use your coding harness | **Workshop** chats with a coding harness installed on your computer, such as Claude Code, Codex, Gemini CLI or OpenCode. Chats start read-only. Any harness that speaks the [Agent Client Protocol](https://agentclientprotocol.com) can be added. |
| Try a fix | **Workshop** drafts a small change from a snippet and a failing case, using the model built into your browser. It is free. Bigger changes go to your coding harness. Run tests in a trusted local checkout. |
| Unblock a contributor | **Command center**, **Triage** and **Pull requests** surface waiting reviews, stalled claims and priority reasons. |
| Improve project health | **Community** and **Repo to-do** help maintainers spot newcomers and missing documentation. |

## Choose your model

Discovery, pickup advice and review queues work without a paid model. Small fixes in Workshop use only the model built into your browser, where it has one. If a download is needed, you decide when to start it. For bigger changes, connect your coding harness. For reports on repos, issues and pull requests, choose a provider and add your own key under Settings → AI: Anthropic, Gemini, OpenAI, Groq, DeepSeek, or any public HTTPS address that speaks the OpenAI or Anthropic format. You pay that provider. Harness chats use the harness already set up on your computer, with the subscription or API key it is signed in with, and that harness sends your code to its own model provider.

Model output is a draft. Review it and run the test before proposing a change. Never paste secrets into a task or publish private logs.

## Run the checks

Use Node 22 and npm. No cloud credentials are needed for the test suites.

```sh
git clone https://github.com/CosmicMagnetar/openTriage.git
cd openTriage
(cd backend-ts && npm ci --ignore-scripts && npm test -- --runInBand)
(cd frontend_new && npm ci --ignore-scripts && npx vitest run && node --test scripts/check-workshop.mjs)
```

For GitHub login, local development and deployment, follow the [operator guide](PRODUCTION.md). The active applications are [frontend_new](frontend_new) and [backend-ts](backend-ts). The earlier stack is documented in the [historical overview](LEGACY-README.md).

## Contributing

1. [Find a starter issue](https://github.com/CosmicMagnetar/openTriage/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22) or [report a reproducible problem](https://github.com/CosmicMagnetar/openTriage/issues/new/choose). Mention which workspace you use and check for an existing claim.
2. Fork the repo, create a branch and read [the repository map](AGENTS.md). Keep one user-visible outcome per pull request.
3. Add a failing case, implement the change and run the relevant checks. For UI changes, include desktop and phone evidence with personal data removed.
4. Open a pull request with the expected behavior, checks run and any remaining risk. For changes involving accounts, verify a second user cannot see the first user's data.

Useful first contributions include a pickup-rule fixture, a keyboard navigation regression test or a clearer setup instruction. If OpenTriage helped you land a contribution, share the issue and PR with the maintainers so they can learn what worked.
