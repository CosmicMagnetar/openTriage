# OpenTriage operator guide

## Before accepting users

Treat credentials previously committed to the legacy Python environment as compromised. Revoke the exposed OpenRouter key and replace the GitHub OAuth secret at the provider. Review usage and billing, invalidate any reused signing secrets and check the old database configuration for credentials. Never copy those values into another environment. Keep incident details private. Redaction in a new commit does not revoke credentials or remove earlier revisions.

If a signing secret was also used to encrypt personal provider keys, plan for users to re-enter their keys or migrate them securely before rotation. The current implementation returns no usable key when decryption fails. Keep reviewed backups separate from the deployment.

## Run a staging instance

Use Node 22 and npm. Run commands from the repository root unless indicated otherwise. The active backend is a long-running Next.js and Socket.IO server. The frontend is static Vite output. Root Compose runs only the API. Run `docker compose up --build backend-ts` after configuring backend-ts/.env.local and the staging database. Run the web development server separately. Use `./check_system.sh` for local readiness, or supply WEB_ORIGIN and API_ORIGIN for deployed checks.

1. Create a dedicated GitHub OAuth app and an empty staging Turso database. Configure the callback as the public API origin followed by `/api/auth/github/callback`. Use separate OAuth apps and databases for staging and production.
2. Install both applications with `npm ci --ignore-scripts` in each directory. Configure the following values through the process environment. For local development use ignored `.env.local` files. Export `PORT`, `HOSTNAME` and `NODE_ENV` in the shell before starting the custom server.
3. Review [the schema](backend-ts/src/db/schema.ts) and [SQL changes](backend-ts/src/db/migrations). On an **empty staging database only**, run `npm run db:push` in backend-ts and review the proposed changes. For existing installations, back up first, compare the actual schema and use reviewed migrations. CI never changes your database.
4. Start `npm run dev` in backend-ts and frontend_new in separate terminals. Verify sign-in, sign-out and role switching before adding model keys. A build or health response alone does not prove OAuth works.

| Setting | Where | Purpose |
| --- | --- | --- |
| API_URL | Backend | External API origin, e.g. http://localhost:3001 for development. No trailing slash |
| FRONTEND_URL | Backend | Exact web origin, e.g. http://localhost:5173. Used for OAuth redirects and CORS |
| EXTRA_FRONTEND_ORIGINS | Backend | Optional comma-separated exact origins for known previews. No wildcard |
| GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET | Backend | Dedicated OAuth app. Review requested scopes, including repo and read:org, before rollout |
| JWT_SECRET, AI_KEY_SECRET | Backend | Independent high-entropy secrets kept stable across replicas. AI_KEY_SECRET (or JWT_SECRET when it is unset) also encrypts stored GitHub tokens: changing it makes everyone sign in again, and releases from before token encryption cannot read them after a rollback. Generate each separately with a secret manager |
| TURSO_DATABASE_URL, TURSO_AUTH_TOKEN | Backend | Use the existing libsql:// or https:// endpoint and a separate token. Never put credentials in the URL |
| REPLICA_DB_PATH | Backend | Writable, instance-specific absolute path **outside the Git checkout**. Keep the same replica path and encryption key across upgrades. Local replicas are excluded from Git and Docker |
| SYNC_INTERVAL | Backend | Replica synchronization interval in seconds, default 60 |
| GITHUB_TOKENS | Backend | Comma-separated tokens with read-only access to public data. One free token is enough: GitHub's hourly limit is per account, so more tokens from the same account add nothing. Replace it before it expires. Used for the daily bounty sync, README badges and the browser extension. Without one, the bounty sync shares GitHub's small unauthenticated limit and will usually fail, and the extension lookup is off |
| GITHUB_WEBHOOK_SECRET | Backend | Must match the secret set on the GitHub webhook. Without it every webhook is rejected, so pages do not update live |
| VITE_BACKEND_URL | Frontend build | Public API origin only. Never put a secret in a Vite variable |

Production requires the Turso endpoint and token for both reads and writes. Only the disposable CI fixture sets ALLOW_LOCAL_REPLICA=true with an explicit replica path and no credentials. Do not use that override for your deployment. Readiness checks the local users table, so verify remote sync separately during staging.

For a production build run `npm run build` in each application. Serve `frontend_new/build` with an SPA fallback to index.html. Start the API using `NODE_ENV=production npm start` in backend-ts or build `docker build -t opentriage-api backend-ts`. Supply credentials at runtime, mount writable replica storage and forward WebSocket upgrades. The container listens on 7860 by default. Use HTTPS and a dedicated hostname for each service.

### Release order

1. Stage the API with `backend-ts/scripts/prepare-space.sh <new-folder>`, review it, then commit and push from that folder. Wait for `/api/health` to report healthy. GitHub tokens saved by earlier releases are encrypted shortly after the server starts. Opportunities, including bounties, sync at most once every 24 hours. The server checks hourly, and a deploy does not trigger an early sync, so new bounty rules can take up to about 25 hours to show. `GET /api/programs` returns the last sync time as `sync.lastCheckedAt`.
2. Merge to `main`. Vercel publishes the frontend from there.
3. Run the [deployment checks](.github/workflows/smoke.yml), then sign in once.

The API goes first because the new frontend calls routes the old API does not have.

## Costs and privacy

- The server has no shared model key. Every AI request uses the signed-in user's own key. Remove OPENROUTER_API_KEY, AI_ENGINE_URL, AI_ENGINE_API_KEY, ABLY_API_KEY and ALLOW_SPONSORED_AI from existing installations: nothing reads them. Pause any copy of the retired AI engine that is still deployed, because it keeps its own credentials.
- Find work, pickup advice, basic repo context and review queues use GitHub data. GitHub requests, compute, bandwidth and database operations still consume quotas.
- **Fix on device** appears only when the browser reports an available model. The snippet stays in the browser. If a download is available, the user can explicitly start it. There is no automatic download or paid retry.
- **Generate with my key** sends the task, snippet and example through the server to the signed-in user's chosen provider. Limit each request to 800 task characters, 3,000 source characters, 80 lines and 1,000 example characters. The 10-second per-process cooldown is not a distributed spending limit. Add ingress body limits, account quotas and provider budget alerts before scaling.
- **AI reports** make at most two model calls and read about 40 files at a fixed commit. They run in the server process, so a restart loses a run in progress and the user has to start it again. Reports are saved per user, commit and model, never shared between users.
- **Workshop** runs in a trusted checkout. Starting a chat needs approval in the terminal, and so does switching it to edit mode. Read-only relies on the harness honouring its own mode. It is not an operating system sandbox. Chat text and test output are visible to the paired origin. Stop the helper to revoke its code. Disconnecting the page does not end a chat.
- The helper is a downloaded file. After a release that changes it, users must download it again.
- Personal Quick Fix snippets are not placed in the shared cache. Repository lens, response, tree and file caches use reader-specific keys. Verify account isolation and permission changes on a private staging repository before launch.

## Release checklist

1. Require both jobs in **Verify OpenTriage** on protected branches. Use read-only pull request permissions and keep secrets out of dependency installation, tests and image builds. Enable secret scanning and push protection in the repository if available. The included path and pattern guard has limited coverage. Keep the lockfile audit enabled for both applications. Revisit the glob, test-exclude, esbuild and selector parser overrides when their upstream packages adopt patched versions. Test both CI and development tooling before removing an override.
2. Run the [verification workflow](.github/workflows/verify.yml) on a clean checkout. The server smoke test uses a disposable local users table. The container test runs without network access. Neither test exercises production data.
3. Release the matching backend and frontend revision to staging through your existing hosts. Configure GitHub environments named staging and production with WEB_ORIGIN and API_ORIGIN. Run **Check deployed OpenTriage** against staging. This checks live routing, the API origin in the built bundle, CORS, database readiness and signed-out rejection. It does not deploy anything.
4. Use two test accounts to verify contributor search, issue ownership, local and personal-key fixes, AI reports, maintainer review queues and access revocation. Check denied permissions, expired sessions, an unavailable provider and slow GitHub responses.
5. Record the previous frontend deployment ID, API image digest and compatible database version. Promote the tested pair only after approval. Repeat the [deployment checks](.github/workflows/smoke.yml) against production. If sign-in breaks, errors rise or unexpected billing occurs, restore the previous compatible pair. Never roll back to leaked credentials.

## Performance and launch criteria

Measure cold and warm p50 and p95 time to usable results on Find work and Triage. Track upstream GitHub requests per view, remaining rate budget, stale responses, database reads, 5xx errors and provider requests by billing mode. Exclude tokens, task content, private repo names and user identifiers from metrics. Compare with a baseline on the same fixture. The concurrency regression tests count calls, not production latency.

Start with a small pilot across both roles. Observe whether contributors can find an available issue, produce a tested fix and open a PR. Ask maintainers whether pickup advice reduced duplicate work and whether they could find a waiting review. Publish examples with permission. Track return contributors, time to first review and merged fixes alongside stars.

Before a public campaign, publish a reviewed privacy notice, retention and deletion instructions and an accurate walkthrough of the shipped release. Check the [private reporting channel](.github/SECURITY.md) after transferring or forking the repository. Verify the claims using pilot evidence. Avoid advertising model accuracy, adoption numbers or savings without measurements.
