/** Pure helpers for text going to and coming from a model. */

/** Untrusted text goes in a fenced block so instructions inside it are treated as data. */
export function quoteUntrusted(label: string, text: string, max = 4000): string {
    return `<${label}>\n${text.slice(0, max).replace(new RegExp(`</?${label}>`, "g"), "")}\n</${label}>`;
}

/** First JSON object in a reply (handles ```json fences and prose around it). */
export function firstJson(text: string): unknown {
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/)?.[1];
    const src = fenced ?? text;
    const start = src.indexOf("{");
    const end = src.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    try { return JSON.parse(src.slice(start, end + 1)); } catch { return null; }
}
