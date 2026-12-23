import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createClient } from '@libsql/client';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/libsql';
import { users } from '@/db/schema';
import { openToken, sealStoredTokens, sealToken, type TokenDb } from '@/lib/account/tokenBox';

const env = process.env;
beforeEach(() => { process.env = { ...env, AI_KEY_SECRET: 'unit-test-secret' }; });
afterEach(() => { process.env = env; });

describe('GitHub token encryption', () => {
    it('round-trips, never stores the plain token, and differs each time', () => {
        const a = sealToken('sample-token');
        expect(a).not.toContain('sample-token');
        expect(a).not.toBe(sealToken('sample-token'));
        expect(openToken(a)).toBe('sample-token');
    });
    it('still reads tokens saved before encryption', () => expect(openToken('older-plain-token')).toBe('older-plain-token'));
    it('a changed secret or damaged value means signing in again, not a crash', () => {
        const a = sealToken('sample-token');
        expect(openToken(a.slice(0, -6) + 'AAAA==')).toBe('');
        process.env.AI_KEY_SECRET = 'another-secret';
        expect(openToken(a)).toBe('');
    });
    it('the column encrypts on write, decrypts on read, and old rows are upgraded once', async () => {
        const dir = mkdtempSync(join(tmpdir(), 'ot-token-'));
        const client = createClient({ url: `file:${join(dir, 't.db')}` });
        try {
            const db = drizzle(client);
            await client.execute('CREATE TABLE users (id TEXT PRIMARY KEY, github_id INTEGER, username TEXT, avatar_url TEXT, role TEXT, github_access_token TEXT, created_at TEXT, updated_at TEXT)');
            await db.insert(users).values({ id: 'new', githubId: 1, username: 'n', avatarUrl: '', githubAccessToken: 'new-token', createdAt: '', updatedAt: '' });
            await client.execute("INSERT INTO users (id, github_access_token) VALUES ('old','old-token'),('none',NULL)");
            expect(await sealStoredTokens(db as unknown as TokenDb)).toBe(1);
            expect(await sealStoredTokens(db as unknown as TokenDb)).toBe(0);
            const raw = JSON.stringify((await client.execute('SELECT github_access_token FROM users')).rows);
            expect(raw).not.toMatch(/new-token|old-token/);
            const read = async (id: string) => (await db.select({ t: users.githubAccessToken }).from(users).where(eq(users.id, id)))[0].t;
            expect([await read('new'), await read('old'), await read('none')]).toEqual(['new-token', 'old-token', null]);
        } finally { client.close(); rmSync(dir, { recursive: true, force: true }); }
    });
});
