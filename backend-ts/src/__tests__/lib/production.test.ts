import { NextRequest } from "next/server";
import { middleware } from "@/middleware";
import { GET } from "@/app/api/health/route";
import { db } from "@/db";

jest.mock("@/db", () => ({ db: { select: jest.fn() } }));

test("public health reports readiness without details of failures or environment", async () => {
    const limit = jest.fn().mockResolvedValueOnce([]).mockRejectedValueOnce(new Error("private connection string"));
    (db.select as jest.Mock).mockReturnValue({ from: () => ({ limit }) });
    const healthy = await GET();
    expect(healthy.headers.get("cache-control")).toBe("no-store");
    expect(await healthy.json()).toEqual({ status: "healthy", database: "connected", timestamp: expect.any(String) });
    const down = await GET();
    expect(down.status).toBe(503);
    expect(await down.json()).toEqual({ status: "unhealthy", database: "disconnected", timestamp: expect.any(String) });
});

test("only configured frontend origins receive CORS access", async () => {
    const allowed = process.env.FRONTEND_URL || "https://open-triage.vercel.app";
    for (const origin of [allowed, "https://unrelated.vercel.app"]) {
        const response = await middleware(new NextRequest("https://api.example/api/health", {
            method: "OPTIONS", headers: { origin },
        }));
        expect(response.headers.get("access-control-allow-origin")).toBe(origin === allowed ? allowed : "");
    }
});

test("requests with credentials cannot enter a shared HTTP cache", async () => {
    const response = await middleware(new NextRequest("https://api.example/api/health", {
        headers: { authorization: "Bearer fixture" },
    }));
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("vary")).toContain("Origin");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
});
