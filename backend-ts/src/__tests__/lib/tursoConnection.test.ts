import { tursoConnection } from "@/db/connection";

const production = { NODE_ENV: "production" } as const;
const url = "libsql://example.turso.io";

test("the replica and primary writer require a distinct credential and secure endpoint", () => {
    const env = { ...production, TURSO_DATABASE_URL: url, TURSO_AUTH_TOKEN: "fixture" };
    expect(tursoConnection(env)).toEqual({ url, authToken: "fixture" });
    expect(() => tursoConnection(production)).toThrow("remote Turso");
    expect(() => tursoConnection({ ...production, TURSO_DATABASE_URL: url })).toThrow("token");
    for (const endpoint of ["file:local", "http://example.org", url + "?token=redacted", "bad-url"]) {
        expect(() => tursoConnection({ ...env, TURSO_DATABASE_URL: endpoint })).toThrow();
    }
});

test("only a deliberate, credential-free test replica can boot without Turso in production mode", () => {
    const local = { ...production, ALLOW_LOCAL_REPLICA: "true", REPLICA_DB_PATH: "/tmp/fixture.db" };
    expect(tursoConnection(local)).toBeNull();
    expect(() => tursoConnection({ ...local, TURSO_AUTH_TOKEN: "fixture" })).toThrow();
    expect(() => tursoConnection({ ...local, REPLICA_DB_PATH: "" })).toThrow();
});
