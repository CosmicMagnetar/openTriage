import { NextRequest, NextResponse } from "next/server";
import { POST } from "@/app/api/ai/quick-fix/route";
import { requireAuth } from "@/lib/auth";
import { loadKey } from "@/lib/ai/byok";
import { callModel } from "@/lib/ai/callModel";

jest.mock("@/lib/auth", () => ({ requireAuth: jest.fn() }));
jest.mock("@/lib/ai/byok", () => ({ loadKey: jest.fn() }));
jest.mock("@/lib/ai/callModel", () => ({ callModel: jest.fn() }));
const task = { task: "add", source: "return a-b", example: "add(1,1) should be 2" };
const call = (body = task) => POST(new NextRequest("https://example.org/api/ai/quick-fix", {
    method: "POST", body: JSON.stringify(body),
}));
let id = 0;
beforeEach(() => {
    jest.clearAllMocks();
    (requireAuth as jest.Mock).mockResolvedValue({ user: { id: String(++id) } });
    (loadKey as jest.Mock).mockResolvedValue({ provider: "openrouter", apiKey: "personal" });
});

test("rejects signed-out, incomplete and oversized requests before inference", async () => {
    (requireAuth as jest.Mock).mockResolvedValueOnce({ error: NextResponse.json({}, { status: 401 }) });
    expect((await call()).status).toBe(401);
    expect((await call({ ...task, example: "" })).status).toBe(400);
    expect((await call({ ...task, source: "x\n".repeat(81) })).status).toBe(413);
    expect(callModel).not.toHaveBeenCalled();
});
test("disabled or unavailable model returns fallback", async () => {
    (loadKey as jest.Mock).mockResolvedValueOnce(null);
    expect((await call()).status).toBe(412);
    expect(callModel).not.toHaveBeenCalled();
    (callModel as jest.Mock).mockResolvedValue(null);
    expect((await call()).status).toBe(503);
});
test.each(["{}", "partial", '{"code":"return a-b","reason":"ok","test":"ok"}'])("rejects unusable response %s", async text => {
    (callModel as jest.Mock).mockResolvedValue({ text });
    expect((await call()).status).toBe(422);
});
test("returns only reviewed fields and throttles repeats per user", async () => {
    const fix = { code: "return a+b", reason: "add", test: "assert add(1,1)==2" };
    (callModel as jest.Mock).mockResolvedValue({ text: JSON.stringify({ ...fix, extra: "ignored" }), model: "user-model" });
    expect(await (await call()).json()).toEqual({ ...fix, model: "user-model", provider: "openrouter" });
    expect(loadKey).toHaveBeenCalledWith(String(id));
    expect(callModel).toHaveBeenCalledWith({ provider: "openrouter", apiKey: "personal" }, expect.objectContaining({ maxTokens: 1800 }));
    expect((await call()).status).toBe(429);
    expect(callModel).toHaveBeenCalledTimes(1);
});
