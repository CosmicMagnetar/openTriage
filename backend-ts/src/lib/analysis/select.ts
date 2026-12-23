/**
 * Which files to read for an analysis. Pure: paths in, paths out.
 * Never picks likely secrets, generated or vendored code, lockfiles or binaries.
 */
export type Kind = "repo" | "issue" | "pr";
export interface TreeFile { path: string; size: number; sha: string }

/** Read without asking the model, then how many more the model may ask for. */
export const FIRST_FILES = 16;
export const MORE_FILES = 24;
/** Characters of source per file and per report. */
export const FILE_CHARS = 24_000;
export const TOTAL_CHARS = 240_000;
/** A quick report reads the first files only, less of each, in one request. */
export const QUICK_FILE_CHARS = 10_000;
export const QUICK_CHARS = 80_000;
const MAX_BYTES = 400_000;

const SECRET = /(^|\/)(\.env(\.[^/]*)?|\.npmrc|\.pypirc|\.netrc|\.htpasswd|id_(rsa|dsa|ecdsa|ed25519)[^/]*|[^/]*(credentials?|secrets?)\.(json|ya?ml|toml|ini|txt|env)|[^/]*\.(pem|key|p12|pfx|jks|keystore|kdbx|tfstate|tfvars))$/i;
const SAFE_ENV = /(^|\/)\.env\.(example|sample|template)$/i;
const VENDORED = /(^|\/)(node_modules|vendor|third_party|dist|build|out|target|coverage|\.next|\.git|\.venv|venv|__pycache__|site-packages|Pods|__snapshots__)\//;
const GENERATED = /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|poetry\.lock|uv\.lock|Pipfile\.lock|Cargo\.lock|Gemfile\.lock|composer\.lock|go\.sum|flake\.lock)$|\.(min\.(js|css)|map|snap)$|\.(pb\.go|pb2?\.py|g\.dart|generated\.[a-z]+)$|_pb2(_grpc)?\.py$/i;
const CODE = /\.(m?[jt]sx?|c[jt]s|py|go|rs|java|kts?|scala|rb|php|cs|fs|cpp|cc|cxx|c|h|hpp|swift|m|mm|ex|exs|erl|dart|lua|r|jl|clj|hs|ml|zig|nim|sol|vue|svelte|astro|sh|bash|ps1|sql|graphql|proto|tf)$/i;
const TEXT = /\.(md|mdx|rst|txt|json|ya?ml|toml|ini|cfg|xml|gradle|html|css|scss)$|(^|\/)(Dockerfile|Makefile|Procfile|Gemfile|Rakefile|Justfile|CODEOWNERS|\.env\.(example|sample|template))$/i;
const TEST = /(^|\/)(tests?|spec|__tests__|e2e|testing)\/|[._-](test|spec)\.[a-z]+$|_test\.[a-z]+$|(^|\/)test_[^/]+$/i;
const MANIFEST = /(^|\/)(package\.json|pyproject\.toml|setup\.py|requirements\.txt|go\.mod|Cargo\.toml|pom\.xml|build\.gradle(\.kts)?|Gemfile|composer\.json|mix\.exs|Makefile|Dockerfile|docker-compose\.ya?ml|[^/]+\.csproj)$/i;
const GUIDE = /^(README|AGENTS|ARCHITECTURE|CONTRIBUTING|DESIGN)(\.[a-z]+)?$|^docs\/(architecture|design|overview)[^/]*$/i;
const ENTRY = /(^|\/)(main|index|app|server|cli|cmd|manage|wsgi|asgi|__main__|lib|mod|program|application|routes?|router|urls|middleware)\.[a-z]+$/i;
const CORE = /(^|\/)(api|routes?|controllers?|handlers?|services?|core|auth|db|models?|store|schema|config|lib|internal|pkg|cmd)\//i;

/** True when a file may be sent to the user's AI provider. */
export function readable(path: string, size = 0): boolean {
    if (SECRET.test(path) && !SAFE_ENV.test(path)) return false;
    if (VENDORED.test(path) || GENERATED.test(path) || size > MAX_BYTES) return false;
    return CODE.test(path) || TEXT.test(path);
}

/** Lockfiles, build output and vendored code: nobody wrote these by hand. */
export const isGenerated = (path: string) => VENDORED.test(path) || GENERATED.test(path);
export const isTest = (path: string) => TEST.test(path);
const stem = (path: string) => path.split("/").pop()!.replace(/\.[^.]+$/, "").replace(/([._-](test|spec)|_test)$/i, "").replace(/^test_/i, "").toLowerCase();

export interface RankInput {
    kind: Kind;
    files: TreeFile[];
    /** Files the issue names, or that similar work touched. */
    mentioned?: string[];
    /** Files the pull request changes. */
    changed?: string[];
    /** Words from the issue or pull request. */
    words?: string[];
    /** Extra patterns the repo marks as generated. */
    generated?: (path: string) => boolean;
}

/** Readable files, most useful first. */
export function rankFiles(input: RankInput): TreeFile[] {
    const mentioned = new Set(input.mentioned);
    const changed = new Set(input.changed);
    const changedStems = new Set([...changed, ...mentioned].map(stem));
    const nearby = new Set([...changed, ...mentioned].map((p) => p.slice(0, p.lastIndexOf("/") + 1)).filter(Boolean));
    const words = (input.words ?? []).map((w) => w.toLowerCase()).filter((w) => w.length > 2);

    const score = ({ path }: TreeFile): number => {
        const code = CODE.test(path);
        const test = TEST.test(path);
        const depth = path.split("/").length - 1;
        let s = code ? 10 : 0;
        if (changed.has(path)) s += 1000;
        if (mentioned.has(path)) s += 800;
        if (GUIDE.test(path)) s += input.kind === "repo" ? 120 : 40;
        if (MANIFEST.test(path)) s += depth === 0 ? 90 : depth === 1 ? 60 : 5;
        if (code && !test) {
            if (ENTRY.test(path)) s += 45;
            if (CORE.test(path)) s += 20;
        }
        if (input.kind !== "repo") {
            if (code && changedStems.has(stem(path))) s += test ? 150 : 90;
            if (nearby.has(path.slice(0, path.lastIndexOf("/") + 1))) s += 30;
            const lower = path.toLowerCase();
            const name = stem(path);
            for (const w of words) s += name.includes(w) ? 55 : lower.includes(w) ? 20 : 0;
        } else if (test) s -= 5;
        return s - depth * 3;
    };

    const ranked = input.files
        .filter((f) => readable(f.path, f.size) && !input.generated?.(f.path))
        .map((file) => ({ file, s: score(file) }))
        .sort((a, b) => b.s - a.s || a.file.path.localeCompare(b.file.path));
    if (input.kind !== "repo") return ranked.map((r) => r.file);

    // A repo report should cover the repo, so each further file from one folder counts for less.
    const seen = new Map<string, number>();
    return ranked
        .map((r) => {
            const parts = r.file.path.split("/");
            const area = parts.slice(0, Math.min(2, parts.length - 1)).join("/");
            const n = seen.get(area) ?? 0;
            seen.set(area, n + 1);
            return { file: r.file, s: r.s - (area ? n * 8 : 0) };
        })
        .sort((a, b) => b.s - a.s || a.file.path.localeCompare(b.file.path))
        .map((r) => r.file);
}

export interface SourceFile { path: string; lines: string[]; clipped: boolean }

/** Cut a file to its share of the budget at a line break. Null when it must not be sent. */
export function toSource(path: string, text: string, budget = FILE_CHARS): SourceFile | null {
    if (text.includes("\u0000") || /-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(text)) return null;
    const all = text.replace(/\r\n?/g, "\n").split("\n");
    const limit = Math.min(budget, FILE_CHARS);
    const lines: string[] = [];
    let used = 0;
    for (const line of all) {
        used += line.length + 1;
        if (used > limit) break;
        lines.push(line);
    }
    return lines.length ? { path, lines, clipped: lines.length < all.length } : null;
}
