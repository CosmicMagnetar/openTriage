/**
 * Safe reads from a caught value, which TypeScript types as `unknown`.
 * GitHub (Octokit) errors carry an HTTP `status`; plain errors do not.
 */

function field(error: unknown, name: "status" | "message" | "stack"): unknown {
    return typeof error === "object" && error !== null
        ? (error as Record<string, unknown>)[name]
        : undefined;
}

/** HTTP status of a GitHub API error, or undefined for any other error. */
export function errorStatus(error: unknown): number | undefined {
    const status = field(error, "status");
    return typeof status === "number" ? status : undefined;
}

export function errorMessage(error: unknown): string | undefined {
    const message = field(error, "message");
    return typeof message === "string" ? message : undefined;
}

export function errorStack(error: unknown): string | undefined {
    const stack = field(error, "stack");
    return typeof stack === "string" ? stack : undefined;
}
