/**
 * One request to the user's chosen provider with the user's own key.
 * - Anthropic: official SDK, Claude Opus 5.5 by default, effort set
 *   explicitly, server-side refusal fallback on ("default" routing).
 * - OpenRouter / OpenAI: their chat-completions endpoint.
 * Returns the text, or throws an AiError with a message safe to show.
 */
import type { StoredKey } from "./byok";
import { DEFAULT_MODEL } from "./byok";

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
            output_config: { effort: "medium", ...(input.schema ? { format: { type: "json_schema" as const, schema: input.schema } } : {}) },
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
        if (e instanceof Anthropic.RateLimitError) throw new AiError(429, "Your Anthropic key hit its rate limit. Try again shortly.");
        if (e instanceof Anthropic.BadRequestError) throw new AiError(400, `Anthropic rejected the request: ${e.message.slice(0, 200)}`);
        if (e instanceof Anthropic.APIError) throw new AiError(502, `Anthropic error ${e.status ?? ""}`.trim());
        throw new AiError(502, "Could not reach Anthropic.");
    }
}

async function chatCompletions(url: string, key: StoredKey, input: CallInput, model: string, limit: "max_tokens" | "max_completion_tokens" = "max_tokens"): Promise<string> {
    let res: Response;
    try {
        res = await fetch(url, {
            method: "POST",
            headers: { Authorization: `Bearer ${key.apiKey}`, "Content-Type": "application/json" },
            body: JSON.stringify({
                model,
                [limit]: input.maxTokens ?? 16000,
                messages: [{ role: "system", content: input.system }, { role: "user", content: input.prompt }],
            }),
            signal: AbortSignal.timeout(input.timeoutMs ?? 180_000),
        });
    } catch {
        throw new AiError(502, "Could not reach the AI provider.");
    }
    if (res.status === 401 || res.status === 403) throw new AiError(400, "Your key was rejected. Check it in Settings.");
    if (res.status === 429) throw new AiError(429, "Your key hit its rate limit. Try again shortly.");
    if (res.status === 402) throw new AiError(402, "Your AI provider account is out of credit.");
    if (res.status === 413) throw new AiError(413, "This is too large for the model you chose. Pick one with a larger context in Settings.");
    if (!res.ok) throw new AiError(502, `AI provider error ${res.status}`);
    const j = (await res.json()) as { choices?: Array<{ message?: { content?: string }; finish_reason?: string }> };
    const text = j.choices?.[0]?.message?.content;
    if (j.choices?.[0]?.finish_reason === "length") throw new AiError(502, "The answer was cut off; try again or pick another model.");
    if (!text) throw new AiError(502, "The AI provider returned an empty answer.");
    return text;
}

export async function callModel(key: StoredKey, input: CallInput): Promise<{ text: string; model: string }> {
    if (key.provider === "anthropic") return { text: await anthropic(key, input), model: key.model || DEFAULT_MODEL.anthropic! };
    if (key.provider === "openrouter") {
        const model = key.model || DEFAULT_MODEL.openrouter!;
        return { text: await chatCompletions("https://openrouter.ai/api/v1/chat/completions", key, input, model), model };
    }
    if (!key.model) throw new AiError(400, "Pick a model for your OpenAI key in Settings.");
    return { text: await chatCompletions("https://api.openai.com/v1/chat/completions", key, input, key.model, "max_completion_tokens"), model: key.model };
}
