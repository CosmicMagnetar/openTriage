// Run after npm run build. Two made-up accounts on the compiled server, with a throwaway
// database: neither may see or change what the other saved. Uses no real keys, and the
// server is stopped before its first background sync, so nothing leaves this machine.
import assert from 'node:assert/strict';
import { createClient } from '@libsql/client';
import jwt from 'jsonwebtoken';
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const directory = await mkdtemp(join(tmpdir(), 'opentriage-accounts-'));
const replica = join(directory, 'fixture.db');
const schema = execFileSync('npx', ['--no-install', 'drizzle-kit', 'export', '--dialect=sqlite', '--schema=./src/db/schema.ts'], { encoding: 'utf8' });
const db = createClient({ url: 'file:' + replica });
await db.executeMultiple(schema);
const now = new Date().toISOString();
for (const [id, githubId] of [['alice', 1], ['bob', 2]]) {
    await db.execute({
        sql: 'INSERT INTO users (id, github_id, username, avatar_url, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        args: [id, githubId, `${id}-example`, '', 'CONTRIBUTOR', now, now],
    });
}
db.close();

const signingKey = randomBytes(32).toString('hex');
const port = '31979';
const child = spawn(process.execPath, ['server.js'], {
    env: {
        PATH: process.env.PATH, HOSTNAME: '127.0.0.1', PORT: port, NODE_ENV: 'production',
        ALLOW_LOCAL_REPLICA: 'true', REPLICA_DB_PATH: replica, NEXT_TELEMETRY_DISABLED: '1',
        JWT_SECRET: signingKey,
    },
    stdio: ['ignore', 'pipe', 'inherit'],
});
let ready = false;
child.stdout.on('data', chunk => {
    if (chunk.toString().includes('Server ready')) ready = true;
});

const token = (id, key = signingKey) => jwt.sign({ user_id: id, role: 'CONTRIBUTOR' }, key, { algorithm: 'HS256', expiresIn: 60 });
async function call(bearer, method, path, body) {
    const res = await fetch(`http://127.0.0.1:${port}/api/${path}`, {
        method, signal: AbortSignal.timeout(5000),
        headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
}

try {
    for (let n = 0; !ready && n < 150 && child.exitCode === null; n++) await delay(100);
    assert(ready, 'Server did not start');
    const alice = token('alice');
    const bob = token('bob');
    const ok = async (...args) => {
        const r = await call(...args);
        assert.equal(r.status, 200, `${args[1]} ${args[2]}: ${JSON.stringify(r.body)}`);
        return r.body;
    };
    const mine = async who => ({
        goals: await ok(who, 'GET', 'me/goals'), programs: await ok(who, 'GET', 'me/programs'),
        key: await ok(who, 'GET', 'me/ai-key'), profile: await ok(who, 'GET', 'profile/settings'),
    });

    for (const [who, name] of [[alice, 'alice-example'], [bob, 'bob-example']]) {
        assert.equal((await ok(who, 'GET', 'auth/me')).username, name);
    }
    // A login signed with any other key, such as a replaced one, is refused.
    assert.equal((await call(token('alice', randomBytes(32).toString('hex')), 'GET', 'me/goals')).status, 401);

    const bobBefore = await mine(bob);
    await ok(alice, 'PUT', 'me/goals', { goals: { languages: ['alice-language'], hoursPerWeek: 7 } });
    await ok(alice, 'PUT', 'me/ai-key', { provider: 'openai', model: 'test-model', apiKey: 'sk-' + randomBytes(24).toString('hex') });
    await ok(alice, 'PUT', 'profile/settings', { public: true });
    await ok(alice, 'PUT', 'learning/note', { repo: 'a/b', number: 1, learned: 'alice-note', different: '', userId: 'bob', user_id: 'bob' });
    const added = await call(alice, 'POST', 'me/programs', { programId: 'p1', programName: 'alice-program', userId: 'bob' });
    assert(added.status < 300, JSON.stringify(added.body));

    const aliceSaved = await mine(alice);
    assert.deepEqual(aliceSaved.goals.goals.languages, ['alice-language']);
    assert.equal(aliceSaved.key.set, true);
    assert.equal(aliceSaved.programs.programs.length, 1);
    assert.deepEqual(await mine(bob), bobBefore, 'Bob sees something Alice saved');

    // Bob knows the id of Alice's row and still can't change or delete it.
    const id = aliceSaved.programs.programs[0].id;
    assert.equal((await call(bob, 'PATCH', `me/programs/${id}`, { programName: 'changed' })).status, 404);
    await call(bob, 'DELETE', `me/programs/${id}`);
    await ok(bob, 'DELETE', 'me/ai-key');
    assert.deepEqual(await mine(alice), aliceSaved, "Bob changed Alice's data");

    assert.equal((await call(bob, 'DELETE', 'me', { confirm: 'alice-example' })).status, 400);
    await ok(bob, 'DELETE', 'me', { confirm: 'bob-example' });
    assert.equal((await call(bob, 'GET', 'me/goals')).status, 401);
    assert.deepEqual(await mine(alice), aliceSaved, "Deleting Bob changed Alice's data");

    const check = createClient({ url: 'file:' + replica });
    const notes = await check.execute('SELECT user_id FROM learning_notes');
    check.close();
    assert.deepEqual(notes.rows.map(r => r.user_id), ['alice']);
    console.log("Two accounts: neither can see or change the other's saved data");
} finally {
    child.kill();
    await rm(directory, { recursive: true, force: true });
}
