/** Setting a credential alone never opts the operator into inference charges. */
export function sponsoredAI(): boolean {
    return process.env.ALLOW_SPONSORED_AI === "true";
}

export function sponsoredKey(): string | undefined {
    return sponsoredAI() ? process.env.OPENROUTER_API_KEY : undefined;
}
