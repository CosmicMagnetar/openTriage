/**
 * Encrypts GitHub access tokens before they reach the database (AES-256-GCM).
 * Used by the `github_access_token` column itself (db/schema.ts), so code that
 * reads or writes the column through drizzle always sees the plain token.
 *
 * Key: AI_KEY_SECRET, else JWT_SECRET. If that secret changes, stored tokens
 * can't be opened any more and people simply sign in again.
 */
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "crypto";
import { sql, type SQL } from "drizzle-orm";

const PREFIX = "enc1.";

let cachedKey: { secret: string; key: Buffer } | null = null;
/** scrypt is slow on purpose and this runs on every request, so the derived key is kept. */
function tokenKey(): Buffer {
    const secret = process.env.AI_KEY_SECRET || process.env.JWT_SECRET;
    if (!secret) throw new Error("Server is missing AI_KEY_SECRET / JWT_SECRET");
    if (cachedKey?.secret !== secret) cachedKey = { secret, key: scryptSync(secret, "opentriage:github-tokens:v1", 32) };
    return cachedKey.key;
}

export function sealToken(plain: string): string {
    if (!plain) return plain;
    const iv = randomBytes(12);
    const c = createCipheriv("aes-256-gcm", tokenKey(), iv);
    const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
    return PREFIX + Buffer.concat([iv, c.getAuthTag(), data]).toString("base64");
}

/** The plain token. Empty when it can't be opened, which every route treats as "sign in again". */
export function openToken(stored: string): string {
    if (!stored.startsWith(PREFIX)) return stored; // saved before encryption; sealed by sealStoredTokens()
    try {
        const raw = Buffer.from(stored.slice(PREFIX.length), "base64");
        const d = createDecipheriv("aes-256-gcm", tokenKey(), raw.subarray(0, 12));
        d.setAuthTag(raw.subarray(12, 28));
        return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8");
    } catch {
        return "";
    }
}

export interface TokenDb { all: <T>(q: SQL) => Promise<T[]>; run: (q: SQL) => Promise<unknown> }

/** Encrypt tokens saved by earlier versions. Safe to repeat; returns how many were changed. */
export async function sealStoredTokens(db: TokenDb): Promise<number> {
    const rows = await db.all<{ id: string; token: string }>(sql`SELECT id, github_access_token AS token FROM users
        WHERE github_access_token <> '' AND substr(github_access_token, 1, ${PREFIX.length}) <> ${PREFIX}`);
    for (const { id, token } of rows) {
        // Matching the old value keeps a token saved by a sign-in at the same moment.
        await db.run(sql`UPDATE users SET github_access_token = ${sealToken(token)} WHERE id = ${id} AND github_access_token = ${token}`);
    }
    return rows.length;
}
