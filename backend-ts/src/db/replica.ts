import { createClient, type Client, type InStatement } from "@libsql/client";

interface ReplicaOptions {
    path: string;
    url: string;
    authToken: string;
    /** Seconds between background refreshes. */
    syncInterval: number;
    encryptionKey?: string;
}

const REFRESH_TRIES = 3;

const isRead = (sql: string) => /^\s*select\b/i.test(sql);

/** Statements that end in the same state when they run twice. A plain INSERT does not. */
const isRepeatable = (sql: string) => /^\s*(update|delete)\b/i.test(sql) || /^\s*insert\b[\s\S]*\bon conflict\b/i.test(sql);

/** Turso closed the connection before replying, so the statement may or may not have run. */
const lostReply = (e: unknown) => /connection closed before message completed/i.test(String(e));

/**
 * The embedded replica: reads come from a local file, writes go to Turso.
 *
 * libsql can refresh the file itself after each write (`readYourWrites`), but it
 * then reports a failed refresh as a failed write and hides the write's own
 * result. Turso does drop idle connections, so saves that had worked answered
 * with a 500. Here the write reports its own result, and the refresh is a
 * separate step that may be tried again.
 */
export function createReplicaClient({ path, url, authToken, syncInterval, encryptionKey }: ReplicaOptions): Client {
    const client = createClient({ url: `file:${path}`, syncUrl: url, authToken, syncInterval, encryptionKey, readYourWrites: false });

    /** Bring our own change into the local file. The write is already safe, so this never throws. */
    async function refresh() {
        for (let i = 1; ; i++) {
            try {
                await client.sync();
                return;
            } catch (e) {
                if (i < REFRESH_TRIES) continue;
                console.warn(`[DB] Saved, but the local copy is behind until the next sync: ${e instanceof Error ? e.message : e}`);
                return;
            }
        }
    }

    const execute = client.execute.bind(client) as (stmt: InStatement, args?: unknown) => ReturnType<Client["execute"]>;
    client.execute = (async (stmt: InStatement, args?: unknown) => {
        const sql = typeof stmt === "string" ? stmt : stmt.sql;
        if (isRead(sql)) return execute(stmt, args);
        try {
            return await execute(stmt, args);
        } catch (e) {
            if (!lostReply(e) || !isRepeatable(sql)) throw e;
            return await execute(stmt, args);
        } finally {
            await refresh();
        }
    }) as Client["execute"];

    const batch = client.batch.bind(client);
    client.batch = async (...args) => {
        try { return await batch(...args); } finally { await refresh(); }
    };

    const transaction = client.transaction.bind(client) as (mode?: "write" | "read" | "deferred") => ReturnType<Client["transaction"]>;
    client.transaction = (async (mode?: "write" | "read" | "deferred") => {
        const tx = await transaction(mode);
        const commit = tx.commit.bind(tx);
        tx.commit = async () => {
            try { await commit(); } finally { await refresh(); }
        };
        return tx;
    }) as Client["transaction"];

    return client;
}
