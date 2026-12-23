// Run after npm run build. Only an empty users table is needed to verify readiness.
import assert from 'node:assert/strict';
import { createClient } from '@libsql/client';
import { spawn } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const directory = await mkdtemp(join(tmpdir(), 'opentriage-smoke-'));
const replica = join(directory, 'fixture.db');
const db = createClient({ url: 'file:' + replica });
await db.execute('CREATE TABLE users (id TEXT PRIMARY KEY)');
db.close();
const port = '31978';
const child = spawn(process.execPath, ['server.js'], {
    env: {
        PATH: process.env.PATH, HOSTNAME: '127.0.0.1', PORT: port, NODE_ENV: 'production',
        ALLOW_LOCAL_REPLICA: 'true', REPLICA_DB_PATH: replica, ALLOW_SPONSORED_AI: 'false', NEXT_TELEMETRY_DISABLED: '1',
        TURSO_DATABASE_URL: '', TURSO_AUTH_TOKEN: '', JWT_SECRET: '',
    },
    stdio: ['ignore', 'pipe', 'inherit'],
});
let ready = false;
child.stdout.on('data', chunk => {
    if (chunk.toString().includes('Server ready')) ready = true;
});
try {
    for (let n = 0; !ready && n < 150 && child.exitCode === null; n++) await delay(100);
    assert(ready, 'Server did not start');
    const get = path => fetch('http://127.0.0.1:' + port + path, { signal: AbortSignal.timeout(5000) });
    const health = await get('/api/health');
    assert.equal(health.status, 200);
    assert.equal((await health.json()).database, 'connected');
    assert.equal((await get('/api/auth/me')).status, 401);
    assert.equal((await get('/')).status, 200);
    console.log('Compiled server passed readiness and signed-out checks');
} finally {
    child.kill();
}
