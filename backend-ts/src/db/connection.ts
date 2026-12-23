/** Shared by the embedded replica and the direct primary writer. */
export function tursoConnection(env: NodeJS.ProcessEnv = process.env) {
    const url = env.TURSO_DATABASE_URL?.trim();
    const authToken = env.TURSO_AUTH_TOKEN?.trim();
    if (!url || url.startsWith("file:")) {
        if (env.NODE_ENV === "production" &&
            !(env.ALLOW_LOCAL_REPLICA === "true" && env.REPLICA_DB_PATH && !url && !authToken)) {
            throw new Error("Production requires a remote Turso database");
        }
        return null;
    }
    let target: URL;
    try {
        target = new URL(url);
    } catch {
        throw new Error("Invalid Turso database URL");
    }
    if (!["libsql:", "https:"].includes(target.protocol) || !target.hostname ||
        target.username || target.password || target.search || target.hash) {
        throw new Error("Use a secure Turso endpoint and a separate token");
    }
    if (!authToken) throw new Error("Missing Turso authentication token");
    return { url, authToken };
}
