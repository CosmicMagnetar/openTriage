/** Saves through the embedded replica when Turso drops a connection. */
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Client } from "@libsql/client";
import { createReplicaClient } from "@/db/replica";

let dir: string, server: ChildProcess, url: string, client: Client;

const drop = (what: { pull?: number; write?: number }) =>
    fetch(`${url}/drop`, { method: "POST", body: JSON.stringify(what) });
const writesSent = async () => {
    const log: string[] = await (await fetch(`${url}/log`)).json();
    return log.filter((l) => /^(insert|update|delete)/i.test(l)).length;
};
const insert = (id: string) => client.execute({ sql: "INSERT INTO notes VALUES (?, ?)", args: [id, "first"] });
const bodyOf = async (id: string) =>
    (await client.execute({ sql: "SELECT body FROM notes WHERE id = ?", args: [id] })).rows.map((r) => r.body);

beforeEach(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "replica-saves-"));
    server = spawn(process.execPath, [path.join(__dirname, "../fixtures/fakeTurso.mjs"), dir], { stdio: ["ignore", "pipe", "ignore"] });
    const port = await new Promise((done) => server.stdout!.once("data", (d) => done(String(d).trim())));
    url = `http://127.0.0.1:${port}`;
    client = createReplicaClient({ path: path.join(dir, "replica.db"), url, authToken: "test", syncInterval: 60 });
    jest.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
    client.close();
    server.kill();
    fs.rmSync(dir, { recursive: true, force: true });
    jest.restoreAllMocks();
});

test("a person sees their own change at once", async () => {
    await insert("a");
    expect(await bodyOf("a")).toEqual(["first"]);
});

test("a save succeeds once when the refresh after it loses its connection", async () => {
    await drop({ pull: 1 });
    await insert("a");
    expect(await bodyOf("a")).toEqual(["first"]);
    expect(await writesSent()).toBe(1);
});

test("a save still succeeds when the refresh keeps failing", async () => {
    await drop({ pull: 50 });
    await insert("a");
    await drop({ pull: 0 });
    await client.sync();
    expect(await bodyOf("a")).toEqual(["first"]);
    expect(await writesSent()).toBe(1);
});

test("a real database error is reported as itself and not repeated", async () => {
    await insert("a");
    await drop({ pull: 1 });
    await expect(insert("a")).rejects.toThrow("UNIQUE constraint failed");
    expect(await writesSent()).toBe(2);
});

test("an update whose reply is lost is sent again; a plain insert is not", async () => {
    await insert("a");
    await drop({ write: 1 });
    await client.execute({ sql: "UPDATE notes SET body = ? WHERE id = ?", args: ["second", "a"] });
    expect(await bodyOf("a")).toEqual(["second"]);
    expect(await writesSent()).toBe(3);

    await drop({ write: 1 });
    await expect(insert("b")).rejects.toThrow("connection closed");
    expect(await writesSent()).toBe(4);
});

test("a transaction is visible after commit, even if the refresh fails once", async () => {
    const tx = await client.transaction("write");
    await tx.execute({ sql: "INSERT INTO notes VALUES (?, ?)", args: ["a", "first"] });
    await drop({ pull: 1 });
    await tx.commit();
    expect(await bodyOf("a")).toEqual(["first"]);
});
