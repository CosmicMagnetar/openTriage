/**
 * Delete everything OpenTriage stores about one user.
 *
 * Foreign-key cascades are not relied on: they only work when the database has
 * them switched on, and several tables (goals, AI key, profile settings) have
 * no foreign key at all. Instead the live database is read, so tables from
 * older versions are covered too, and children go before their parents.
 */
import { sql, type SQL } from "drizzle-orm";

/** The parts of drizzle this needs; lets tests pass an in-memory database. */
export interface AccountDb {
    all: <T>(q: SQL) => Promise<T[]>;
    transaction: (fn: (tx: { run: (q: SQL) => Promise<unknown> }) => Promise<void>) => Promise<void>;
}

/** Columns that hold a user's id. A row with the user in any of them is removed. */
export const USER_COLUMNS = ["user_id", "owner_id", "sender_id", "receiver_id", "mentee_id", "shared_by_id", "mentor_id", "profile_id"];

/**
 * Rows that belong to the user only through a parent row: child table, its
 * column, parent table. Deepest first, so a parent is still there to be matched.
 */
export const CHILDREN: Array<[table: string, column: string, parent: string]> = [
    ["chat_message_attachments", "message_id", "chat_messages"],
    ["chat_message_reactions", "message_id", "chat_messages"],
    ["chat_messages", "session_id", "chat_sessions"],
    ["chat_session_mentees", "session_id", "chat_sessions"],
    ["chat_session_key_points", "session_id", "chat_sessions"],
    ["chat_session_resources", "session_id", "chat_sessions"],
    ["chat_history_messages", "chat_history_id", "chat_history"],
    ["issue_chat_messages", "issue_chat_id", "issue_chats"],
    ["issue_chats", "issue_id", "issues"],
    ["triage_data", "issue_id", "issues"],
    ["private_resources", "issue_id", "issues"],
    ["issues", "repo_id", "repositories"],
    ["resource_tags", "resource_id", "resources"],
    ["user_saved_resources", "resource_id", "resources"],
    ["chat_session_resources", "resource_id", "resources"],
    ["mentor_match_skills", "match_id", "mentor_matches"],
    ["mentor_tech_stack", "mentor_id", "mentors"],
    ["mentor_languages", "mentor_id", "mentors"],
    ["mentor_frameworks", "mentor_id", "mentors"],
    ["mentor_preferred_topics", "mentor_id", "mentors"],
    ["mentor_matches", "mentor_id", "mentors"],
    ["mentorship_requests", "mentor_id", "mentors"],
    ["mentor_ratings", "mentor_id", "mentors"],
];

/** Tables other tables point at: removed last, in this order. */
const PARENTS_LAST = ["chat_messages", "chat_sessions", "chat_history", "issue_chats", "issues", "repositories", "resources", "mentor_matches", "mentors", "profiles"];

const id = (name: string) => sql.identifier(name);

export async function deleteAccount(db: AccountDb, user: { id: string; username: string }): Promise<void> {
    const columns = new Map<string, Set<string>>();
    const rows = await db.all<{ t: string; c: string }>(sql`SELECT m.name AS t, p.name AS c FROM sqlite_master m
        JOIN pragma_table_info(m.name) p WHERE m.type = 'table'`);
    for (const { t, c } of rows) columns.set(t, (columns.get(t) ?? new Set()).add(c));

    /** SQL condition for "this row of `table` is the user's", or null when it cannot be. */
    const owned = (table: string): SQL | null => {
        const tests: SQL[] = USER_COLUMNS.filter((c) => columns.get(table)?.has(c)).map((c) => sql`${id(c)} = ${user.id}`);
        for (const [child, column, parent] of CHILDREN) {
            if (child !== table || !columns.get(table)?.has(column) || !columns.get(parent)?.has("id")) continue;
            const parentOwned = owned(parent);
            if (parentOwned) tests.push(sql`${id(column)} IN (SELECT id FROM ${id(parent)} WHERE ${parentOwned})`);
        }
        return tests.length ? sql.join(tests, sql` OR `) : null;
    };

    const direct = [...columns.keys()].filter((t) => t !== "users" && !PARENTS_LAST.includes(t) && !CHILDREN.some(([c]) => c === t));
    const order = [...new Set([...CHILDREN.map(([c]) => c).filter((t) => !PARENTS_LAST.includes(t)), ...direct, ...PARENTS_LAST])];
    const login = user.username.toLowerCase();

    // All or nothing: a half-deleted account would be worse than an error.
    await db.transaction(async (tx) => {
        for (const table of order) {
            const where = columns.has(table) ? owned(table) : null;
            if (where) await tx.run(sql`DELETE FROM ${id(table)} WHERE ${where}`);
        }
        // Recorded events and shared notes name people by GitHub login.
        if (columns.has("signal_events")) await tx.run(sql`DELETE FROM signal_events WHERE lower(actor) = ${login}`);
        if (columns.has("private_resources")) await tx.run(sql`DELETE FROM private_resources WHERE lower(pr_author) = ${login} OR lower(repo_owner) = ${login}`);
        // Cached GitHub answers: the login or id is part of the key. A cache can only be over-cleared safely.
        if (columns.has("cache_entries")) await tx.run(sql`DELETE FROM cache_entries WHERE instr(lower(key), ${login}) > 0 OR instr(key, ${user.id}) > 0`);
        await tx.run(sql`DELETE FROM users WHERE id = ${user.id}`);
    });
}

/**
 * Ask GitHub to drop the authorization, which also ends every token it issued
 * to OpenTriage for this person. Best effort: false means "do it on GitHub".
 */
export async function revokeGitHubGrant(accessToken: string | null): Promise<boolean> {
    const clientId = process.env.GITHUB_CLIENT_ID;
    const secret = process.env.GITHUB_CLIENT_SECRET;
    if (!accessToken || !clientId || !secret) return false;
    try {
        const res = await fetch(`https://api.github.com/applications/${clientId}/grant`, {
            method: "DELETE",
            headers: {
                Authorization: `Basic ${Buffer.from(`${clientId}:${secret}`).toString("base64")}`,
                Accept: "application/vnd.github+json", "Content-Type": "application/json",
            },
            body: JSON.stringify({ access_token: accessToken }),
            signal: AbortSignal.timeout(10_000),
        });
        return res.status === 204;
    } catch {
        return false;
    }
}
