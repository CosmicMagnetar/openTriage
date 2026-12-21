#!/usr/bin/env bash
# Read-only smoke test for the current Vite and Next.js applications.
set -euo pipefail
cd "$(dirname "$0")"
if [[ -n "${WEB_ORIGIN:-}" || -n "${API_ORIGIN:-}" ]]; then
  : "${WEB_ORIGIN:?Provide both WEB_ORIGIN and API_ORIGIN}"
  : "${API_ORIGIN:?Provide both WEB_ORIGIN and API_ORIGIN}"
  exec node backend-ts/scripts/check-deployment.mjs
fi
node --input-type=module <<'JS'
import assert from 'node:assert/strict';
const settings = { redirect: 'error', signal: AbortSignal.timeout(10000) };
const [web, api] = await Promise.all([
  fetch('http://localhost:5173/', settings),
  fetch('http://localhost:3001/api/health', settings),
]);
assert.equal(web.status, 200);
assert.match(await web.text(), /<title>OpenTriage/i);
assert.equal(api.status, 200);
const health = await api.json();
assert.equal(health.status, 'healthy');
assert.equal(health.database, 'connected');
console.log('OpenTriage frontend and local API are ready.');
JS
