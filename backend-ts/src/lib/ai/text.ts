/** Reads JSON out of a model's reply. */

/** First JSON object in a reply (handles ```json fences and prose around it). */
export function firstJson(text: string): unknown {
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/)?.[1];
    const src = fenced ?? text;
    const start = src.indexOf("{");
    const end = src.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    try { return JSON.parse(src.slice(start, end + 1)); } catch { return null; }
}
