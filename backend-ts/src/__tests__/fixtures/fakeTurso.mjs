/**
 * A stand-in for Turso, good enough for the real libsql client to talk to.
 * It keeps a real SQLite database and serves its WAL frames, like Turso does.
 *
 * Run as its own process: libsql blocks the Node thread while it waits.
 *   node fakeTurso.mjs <folder>        prints its port on the first line
 *   POST /drop {"pull":1,"write":1}    close the connection without a reply, that many times
 *   GET  /log                          what the clients asked for
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import Database from "libsql";

const file = path.join(process.argv[2], "primary.db");
const setup = new Database(file);
setup.exec("PRAGMA journal_mode=WAL; CREATE TABLE notes (id TEXT PRIMARY KEY, body TEXT)");
setup.exec("PRAGMA wal_checkpoint(TRUNCATE)");
setup.close();
const exported = fs.readFileSync(file);
const db = new Database(file);
db.exec("PRAGMA wal_autocheckpoint=0");

const drop = { pull: 0, write: 0 };
const log = [];
const FRAME = 24 + 4096;

const fromHrana = (v) => v.type === "null" ? null : v.type === "integer" ? BigInt(v.value) : v.value;
const toHrana = (v) => v === null ? { type: "null" } : typeof v === "number" ? { type: "integer", value: String(v) } : { type: "text", value: String(v) };

function execute(stmt) {
    log.push(stmt.sql);
    const prepared = db.prepare(stmt.sql);
    const args = (stmt.args ?? []).map(fromHrana);
    if (!prepared.reader) {
        const info = prepared.run(...args);
        return { cols: [], rows: [], affected_row_count: info.changes, last_insert_rowid: String(info.lastInsertRowid) };
    }
    const rows = prepared.raw().all(...args);
    return { cols: prepared.columns().map((c) => ({ name: c.name, decltype: c.type })), rows: rows.map((r) => r.map(toHrana)), affected_row_count: 0, last_insert_rowid: null };
}

function answer(request) {
    try {
        const response = { type: request.type };
        if (request.type === "execute") response.result = execute(request.stmt);
        if (request.type === "get_autocommit") response.is_autocommit = !db.inTransaction;
        if (request.type === "describe") {
            const p = db.prepare(request.sql);
            response.result = { params: [...request.sql.matchAll(/\?/g)].map(() => ({ name: null })), cols: p.reader ? p.columns().map((c) => ({ name: c.name, decltype: c.type })) : [], is_explain: false, is_readonly: false };
        }
        if (request.type === "batch") {
            const steps = request.batch.steps.map((s) => execute(s.stmt));
            response.result = { step_results: steps, step_errors: steps.map(() => null) };
        }
        return { type: "ok", response };
    } catch (e) {
        return { type: "error", error: { message: e.message, code: e.code ?? "SQLITE_ERROR" } };
    }
}

const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks);
    const json = (status, value) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(value)); };

    if (req.url === "/drop") { Object.assign(drop, JSON.parse(body)); return json(200, drop); }
    if (req.url === "/log") return json(200, log);
    if (req.url === "/info") return json(200, { current_generation: 1 });
    if (req.url === "/export/1") return res.end(exported);
    if (req.url.startsWith("/sync/1/") && req.method === "GET") {
        log.push("pull");
        if (drop.pull > 0) { drop.pull--; return req.socket.destroy(); }
        const [start, end] = req.url.split("/").slice(3).map(Number);
        const wal = fs.existsSync(`${file}-wal`) ? fs.readFileSync(`${file}-wal`) : Buffer.alloc(0);
        const frames = wal.subarray(32 + (start - 1) * FRAME, 32 + (end - 1) * FRAME);
        return frames.length ? res.end(frames) : json(400, { generation: 1 });
    }
    if (req.url.endsWith("/pipeline")) {
        const { requests } = JSON.parse(body);
        const results = requests.map(answer);
        // The statement ran, but the client never hears about it.
        if (drop.write > 0 && requests.some((r) => r.type === "execute" || r.type === "batch")) { drop.write--; return req.socket.destroy(); }
        return json(200, { baton: requests.some((r) => r.type === "close") ? null : "b", base_url: null, results });
    }
    log.push(`${req.method} ${req.url}`);
    json(404, {});
});
server.listen(0, "127.0.0.1", () => console.log(server.address().port));
