import { aiEnabled, complete } from "@/lib/ai/llm";
import { callAIEngine } from "@/lib/ai-client";

test("credentials alone cannot trigger hosted inference", async () => {
    const env = process.env;
    const fetcher = jest.spyOn(global, "fetch").mockRejectedValue(new Error("unexpected network"));
    try {
        process.env = { ...env, OPENROUTER_API_KEY: "fixture" };
        delete process.env.ALLOW_SPONSORED_AI;
        expect(aiEnabled()).toBe(false);
        expect(await complete("test")).toBeNull();
        expect((await callAIEngine("/test", {})).success).toBe(false);
        expect(fetcher).not.toHaveBeenCalled();
        process.env.ALLOW_SPONSORED_AI = "true";
        expect(aiEnabled()).toBe(true);
    } finally {
        process.env = env;
        fetcher.mockRestore();
    }
});
