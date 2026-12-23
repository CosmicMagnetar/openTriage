/**
 * Account deletion against a real SQLite file with foreign keys enforced:
 * every table in the schema gets one row for each of two people, one person is
 * deleted, and only the other person's rows may remain.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { is } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/libsql';
import { getTableConfig, SQLiteTable } from 'drizzle-orm/sqlite-core';
import * as schema from '@/db/schema';
import { deleteAccount, revokeGitHubGrant, type AccountDb } from '@/lib/account/delete';

const tables = (Object.values(schema) as unknown[]).filter((t): t is SQLiteTable => is(t, SQLiteTable)).map((t) => getTableConfig(t));
/** Public data that belongs to nobody. */
const SHARED = new Set(['opportunities', 'opportunity_sync_runs']);
const PEOPLE = { ada: 'id-ada', bob: 'id-bob' } as const;

let dir: string;
let client: Client;

beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'ot-delete-'));
    client = createClient({ url: `file:${join(dir, 'test.db')}` });
    await client.execute('PRAGMA foreign_keys = OFF');
    for (const t of tables) {
        const cols = t.columns.map((c) => `"${c.name}" ${c.getSQLType()}${c.primary ? ' PRIMARY KEY' : ''}`);
        const fks = t.foreignKeys.map((f) => { const r = f.reference(); return `FOREIGN KEY ("${r.columns[0].name}") REFERENCES "${getTableConfig(r.foreignTable).name}"("${r.foreignColumns[0].name}")`; });
        await client.execute(`CREATE TABLE "${t.name}" (${[...cols, ...fks].join(', ')})`);
    }
    for (const [login, uid] of Object.entries(PEOPLE)) {
        for (const t of tables) {
            const target = new Map(t.foreignKeys.map((f) => { const r = f.reference(); return [r.columns[0].name, getTableConfig(r.foreignTable).name]; }));
            const value = (c: (typeof t.columns)[number]) => {
                const parent = target.get(c.name);
                if (parent === 'users' || parent === 'profiles' || c.name === 'user_id' || (t.name === 'users' && c.name === 'id')) return uid;
                if (parent) return `${parent}-${login}`;
                if (c.primary) return `${t.name}-${login}`;
                if (['actor', 'username', 'repo_owner', 'pr_author'].includes(c.name)) return login;
                return c.getSQLType() === 'integer' ? (login === 'ada' ? 1 : 2) : `${c.name}-${login}`;
            };
            await client.execute({ sql: `INSERT INTO "${t.name}" VALUES (${t.columns.map(() => '?').join(',')})`, args: t.columns.map(value) });
        }
    }
    await client.executeMultiple(`
        CREATE TABLE user_goals (user_id TEXT PRIMARY KEY, goals TEXT);
        CREATE TABLE user_ai_keys (user_id TEXT PRIMARY KEY, secret TEXT);
        CREATE TABLE profile_settings (user_id TEXT PRIMARY KEY, username TEXT);
        CREATE TABLE cache_entries (key TEXT PRIMARY KEY, value TEXT);
        CREATE TABLE chat_history (id TEXT PRIMARY KEY, user_id TEXT);
        CREATE TABLE chat_history_messages (id INTEGER PRIMARY KEY, chat_history_id TEXT REFERENCES chat_history(id), content TEXT);
        INSERT INTO user_goals VALUES ('id-ada','{}'),('id-bob','{}');
        INSERT INTO user_ai_keys VALUES ('id-ada','x'),('id-bob','x');
        INSERT INTO profile_settings VALUES ('id-ada','ada'),('id-bob','bob');
        INSERT INTO cache_entries VALUES ('na:c:ada','1'),('ctx:o/r#1:id-ada','1'),('na:c:bob','1');
        INSERT INTO chat_history VALUES ('h-ada','id-ada'),('h-bob','id-bob');
        INSERT INTO chat_history_messages VALUES (1,'h-ada','hi'),(2,'h-bob','hi');
        PRAGMA foreign_keys = ON;`);
});
afterEach(() => { client.close(); rmSync(dir, { recursive: true, force: true }); });

const count = async (table: string) => Number((await client.execute(`SELECT count(*) AS n FROM "${table}"`)).rows[0].n);

describe('deleteAccount', () => {
    it('removes one person from every table and leaves the other untouched', async () => {
        await deleteAccount(drizzle(client) as unknown as AccountDb, { id: PEOPLE.ada, username: 'Ada' });
        const names = [...tables.map((t) => t.name).filter((n) => !SHARED.has(n)),
            'user_goals', 'user_ai_keys', 'profile_settings', 'cache_entries', 'chat_history', 'chat_history_messages'];
        const wrong: string[] = [];
        for (const n of names) if (await count(n) !== 1) wrong.push(`${n}: ${await count(n)} rows`);
        expect(wrong).toEqual([]);
        expect((await client.execute('SELECT id FROM users')).rows[0].id).toBe(PEOPLE.bob);
        for (const n of SHARED) expect(await count(n)).toBe(2);
    });

    it('works on an older database that is missing tables', async () => {
        await client.executeMultiple('PRAGMA foreign_keys = OFF; DROP TABLE mentor_match_skills; DROP TABLE cache_entries; DROP TABLE signal_events; DROP TABLE private_resources; PRAGMA foreign_keys = ON;');
        await deleteAccount(drizzle(client) as unknown as AccountDb, { id: PEOPLE.ada, username: 'ada' });
        expect(await count('users')).toBe(1);
    });

    it('deletes nothing when any step fails', async () => {
        await client.execute(`CREATE TRIGGER stop BEFORE DELETE ON users BEGIN SELECT RAISE(ABORT, 'no'); END`);
        await expect(deleteAccount(drizzle(client) as unknown as AccountDb, { id: PEOPLE.ada, username: 'ada' })).rejects.toThrow();
        expect(await count('users')).toBe(2);
        expect(await count('user_goals')).toBe(2);
    });
});

describe('revokeGitHubGrant', () => {
    const env = process.env;
    afterEach(() => { process.env = env; jest.restoreAllMocks(); });
    it('reports false instead of throwing when GitHub cannot be reached', async () => {
        process.env = { ...env, GITHUB_CLIENT_ID: 'cid', GITHUB_CLIENT_SECRET: 'test' };
        jest.spyOn(global, 'fetch').mockRejectedValue(new Error('offline'));
        expect(await revokeGitHubGrant('token')).toBe(false);
        expect(await revokeGitHubGrant(null)).toBe(false);
    });
});
