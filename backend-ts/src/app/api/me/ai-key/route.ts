/**
 * GET    /api/me/ai-key                              { set, provider, model, last4, baseUrl?, format? } (never the key)
 * PUT    /api/me/ai-key { provider, apiKey, model?, baseUrl?, format? }  save (encrypted).
 *        baseUrl and format ("openai" | "anthropic") are for provider "custom" only.
 * DELETE /api/me/ai-key                              remove
 */
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { DEFAULT_MODEL, FORMATS, PROVIDERS, deleteKey, keyStatus, saveKey, validKey, type Endpoint, type Provider } from "@/lib/ai/byok";
import { BlockedAddress, assertPublicHost, cleanBaseUrl } from "@/lib/ai/safeRequest";

const NAME: Record<Exclude<Provider, "custom">, string> = {
    anthropic: "an Anthropic", openrouter: "an OpenRouter", openai: "an OpenAI", gemini: "a Gemini", groq: "a Groq", deepseek: "a DeepSeek",
};

export async function GET(request: NextRequest) {
    const { user, error } = await requireAuth(request);
    if (error) return error;
    return NextResponse.json(await keyStatus(user!.id));
}

export async function PUT(request: NextRequest) {
    const { user, error } = await requireAuth(request);
    if (error) return error;
    const body = await request.json().catch(() => ({}));
    const bad = (error: string) => NextResponse.json({ error }, { status: 400 });
    const provider = PROVIDERS.find((p) => p === body?.provider) as Provider | undefined;
    if (!provider) return bad("Pick a provider from the list");
    const apiKey = typeof body?.apiKey === "string" ? body.apiKey : "";
    if (!validKey(provider, apiKey)) return bad(provider === "custom" ? "Paste the API key for that address" : `That doesn't look like ${NAME[provider]} API key`);
    const model = typeof body?.model === "string" ? body.model.trim() || null : null;
    if (model && !/^[\w./:@+-]{1,100}$/.test(model)) return bad("That model name has characters providers don't use");
    if (!model && !DEFAULT_MODEL[provider]) return bad("Add the model name to use with this key");

    let endpoint: Endpoint | undefined;
    if (provider === "custom") {
        const format = FORMATS.find((f) => f === body?.format);
        if (!format) return bad("Pick the API format: openai or anthropic");
        try {
            endpoint = { baseUrl: cleanBaseUrl(typeof body?.baseUrl === "string" ? body.baseUrl : ""), format };
            await assertPublicHost(endpoint.baseUrl);
        } catch (e) {
            if (e instanceof BlockedAddress) return bad(e.message);
            throw e;
        }
    }
    try {
        return NextResponse.json(await saveKey(user!.id, provider, apiKey, model, endpoint));
    } catch (e) {
        console.error("[ai-key] save failed", e instanceof Error ? e.message : e);
        return NextResponse.json({ error: "Could not save the key" }, { status: 500 });
    }
}

export async function DELETE(request: NextRequest) {
    const { user, error } = await requireAuth(request);
    if (error) return error;
    await deleteKey(user!.id);
    return NextResponse.json({ set: false, provider: null, model: null, last4: null });
}
