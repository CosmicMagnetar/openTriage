/**
 * One request to the user's chosen provider with the user's own key.
 * - Anthropic: official SDK, Claude Opus 5.5 by default, effort set
 *   explicitly, server-side refusal fallback on ("default" routing).
 * - OpenAI, Gemini, Groq, DeepSeek: OpenAI-style chat completions.
 * - Custom: an address the user typed, OpenAI or Anthropic style.
 * Everything except the Anthropic SDK goes through safeRequest.ts.
 * Returns the text, or throws an AiError with a message safe to show.
 */
import { DEFAULT_MODEL, type Provider, type StoredKey } from "./byok";
import { BlockedAddress, postJson } from "./safeRequest";

/** Never status 401: the web app reads that as "signed out of OpenTriage". */
export class AiError extends Error {
    constructor(public status: number, message: string) { super(message); }
}

export interface CallInput {
    system: string;
    prompt: string;
    maxTokens?: number;
    /** Claude only: the answer must match this JSON Schema. Others get the shape from the prompt. */
    schema?: Record<string, unknown>;
    timeoutMs?: number;
    /** "low" for small jobs, where thinking longer only adds waiting. Claude and Gemini only; others keep their default. */
    effort?: "low" | "medium";
}

/** The provider's own trouble, in plain words. The status is only logged. */
export function unavailable(status?: number): AiError {
    console.warn(`[ai] provider answered ${status ?? "without a status"}`);
    return new AiError(502, "The AI provider is having trouble right now. Your key is fine; try again in a few minutes.");
}

/** Anthropic answers 400 for several different causes. Say which one, without its raw text. */
export function badRequest(message: string): AiError {
    if (/credit balance|billing/i.test(message)) return new AiError(402, "Your Anthropic account is out of credit. Add credit in the Anthropic Console, then try again.");
    if (/too long|too many tokens|context (window|length)/i.test(message)) return new AiError(413, "This is too large for the model you chose. Pick one with a larger context in Settings.");
    return new AiError(400, "Anthropic could not use this request. Check the model in Settings, then try again.");
}

async function anthropic(key: StoredKey, input: CallInput): Promise<string> {
    // Loaded lazily so modules (and tests) that don't call Claude never load the SDK.
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const client = new Anthropic({ apiKey: key.apiKey, timeout: input.timeoutMs ?? 180_000, maxRetries: 1 });
    try {
        // Streamed, so a long answer doesn't hit an idle timeout; the SDK puts the message together.
        const res = await client.beta.messages.stream({
            model: key.model || DEFAULT_MODEL.anthropic!,
            max_tokens: input.maxTokens ?? 16000,
            // Thinking is always on for Claude Opus 5.5; effort controls depth and cost (default would be medium too).
            output_config: { effort: input.effort ?? "medium", ...(input.schema ? { format: { type: "json_schema" as const, schema: input.schema } } : {}) },
            // On a safety decline, retry inside the same call on a fallback model chosen by refusal category.
            betas: ["server-side-fallback-2026-07-01"],
            fallbacks: "default",
            system: input.system,
            messages: [{ role: "user", content: input.prompt }],
        }).finalMessage();
        if (res.stop_reason === "refusal") throw new AiError(422, "The model declined this request.");
        if (res.stop_reason === "max_tokens") throw new AiError(502, "The answer was cut off; try again.");
        // Newer than the installed SDK's types: the answer broke the schema and must not be used.
        if ((res.stop_reason as string) === "schema_enforcement_failed") throw new AiError(502, "The model's answer was malformed; try again.");
        if (res.stop_reason === "model_context_window_exceeded") throw new AiError(413, "This is too large for the model you chose. Pick one with a larger context in Settings.");
        let text = "";
        for (const block of res.content) if (block.type === "text") text += block.text;
        return text;
    } catch (e) {
        if (e instanceof AiError) throw e;
        if (e instanceof Anthropic.AuthenticationError) throw new AiError(400, "Your Anthropic key was rejected. Check it in Settings.");
        if (e instanceof Anthropic.PermissionDeniedError) throw new AiError(400, "Your Anthropic key isn't allowed to use this model. Pick another one in Settings.");
        if (e instanceof Anthropic.NotFoundError) throw new AiError(400, "Anthropic doesn't know that model. Pick another one in Settings.");
        if (e instanceof Anthropic.RateLimitError) throw new AiError(429, "Your Anthropic key hit its rate limit. Try again shortly.");
        if (e instanceof Anthropic.BadRequestError) throw badRequest(e.message);
        if (e instanceof Anthropic.APIError) throw unavailable(e.status);
        throw new AiError(502, "Could not reach Anthropic. Try again in a minute.");
    }
}

/** Providers with an OpenAI-style chat endpoint, and the name each uses for the output limit. */
const CHAT: Partial<Record<Provider, { base: string; limit: "max_tokens" | "max_completion_tokens" }>> = {
    openai: { base: "https://api.openai.com/v1", limit: "max_completion_tokens" },
    gemini: { base: "https://generativelanguage.googleapis.com/v1beta/openai", limit: "max_tokens" },
    groq: { base: "https://api.groq.com/openai/v1", limit: "max_completion_tokens" },
    deepseek: { base: "https://api.deepseek.com", limit: "max_tokens" },
};

/** Never repeats what the provider sent back: a custom address could answer with anything. */
async function post(url: string, headers: Record<string, string>, body: unknown, timeoutMs = 180_000): Promise<unknown> {
    let res: { status: number; text: string };
    try {
        res = await postJson(url, headers, body, { timeoutMs });
    } catch (e) {
        if (e instanceof BlockedAddress) throw new AiError(400, e.message);
        throw new AiError(502, "Could not reach the AI provider. Check its address in Settings, or try again in a minute.");
    }
    const { status } = res;
    if (status === 401 || status === 403) throw new AiError(400, "Your key was rejected. Check it in Settings.");
    if (status === 400 || status === 422) throw new AiError(400, "The AI provider rejected the request. Check the key and model name in Settings.");
    if (status === 404) throw new AiError(400, "The AI provider doesn't know that model or address. Check both in Settings.");
    if (status === 429) throw new AiError(429, "Your key hit its rate limit. Try again shortly.");
    if (status === 402) throw new AiError(402, "Your AI provider account is out of credit.");
    if (status === 413) throw new AiError(413, "This is too large for the model or plan you use. Pick another model or provider in Settings.");
    if (status < 200 || status >= 300) throw unavailable(status);
    try { return JSON.parse(res.text); } catch { throw new AiError(502, "The AI provider sent an answer OpenTriage can't read."); }
}

async function chatCompletions(base: string, key: StoredKey, input: CallInput, model: string, limit: "max_tokens" | "max_completion_tokens"): Promise<string> {
    const j = (await post(`${base}/chat/completions`, { Authorization: `Bearer ${key.apiKey}` }, {
        model,
        [limit]: input.maxTokens ?? 16000,
        // Other providers refuse this for models that don't reason.
        ...(key.provider === "gemini" && input.effort ? { reasoning_effort: input.effort } : {}),
        messages: [{ role: "system", content: input.system }, { role: "user", content: input.prompt }],
    }, input.timeoutMs)) as { choices?: Array<{ message?: { content?: unknown }; finish_reason?: string }> } | null;
    const choice = j?.choices?.[0];
    if (choice?.finish_reason === "length") throw new AiError(502, "The answer was cut off; try again or pick another model.");
    const text = choice?.message?.content;
    if (typeof text !== "string" || !text) throw new AiError(502, "The AI provider returned an empty answer.");
    return text;
}

/** Plain Messages request for custom addresses: other servers don't know Claude's beta options. */
async function messages(base: string, key: StoredKey, input: CallInput, model: string): Promise<string> {
    const j = (await post(`${base.replace(/\/v1$/, "")}/v1/messages`, { "x-api-key": key.apiKey, "anthropic-version": "2023-06-01" }, {
        model,
        max_tokens: input.maxTokens ?? 16000,
        system: input.system,
        messages: [{ role: "user", content: input.prompt }],
    }, input.timeoutMs)) as { content?: Array<{ type?: string; text?: unknown }>; stop_reason?: string } | null;
    if (j?.stop_reason === "max_tokens") throw new AiError(502, "The answer was cut off; try again or pick another model.");
    if (j?.stop_reason === "refusal") throw new AiError(422, "The model declined this request.");
    const text = Array.isArray(j?.content) ? j.content.map((b) => (b?.type === "text" && typeof b.text === "string" ? b.text : "")).join("") : "";
    if (!text) throw new AiError(502, "The AI provider returned an empty answer.");
    return text;
}

export async function callModel(key: StoredKey, input: CallInput): Promise<{ text: string; model: string }> {
    const model = key.model || DEFAULT_MODEL[key.provider];
    if (!model) throw new AiError(400, "Pick a model for your AI key in Settings.");
    if (key.provider === "anthropic") return { text: await anthropic(key, input), model };
    if (key.provider === "custom") {
        if (!key.baseUrl) throw new AiError(400, "Add your AI provider's address in Settings.");
        const text = key.format === "anthropic"
            ? await messages(key.baseUrl, key, input, model)
            : await chatCompletions(key.baseUrl, key, input, model, "max_tokens");
        return { text, model };
    }
    const chat = CHAT[key.provider];
    if (!chat) throw new AiError(400, "Save your AI key again in Settings.");
    return { text: await chatCompletions(chat.base, key, input, model, chat.limit), model };
}
