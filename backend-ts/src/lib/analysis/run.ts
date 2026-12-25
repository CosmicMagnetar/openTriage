/**
 * Build one report: read the repo at a fixed commit, let the model ask for
 * more files, get the report, then check it against the source. A quick report
 * skips the asking: one request about the files ranked first.
 */
import type { Octokit } from "@octokit/rest";
import type { StoredKey } from "@/lib/ai/byok";
import { AiError, callModel } from "@/lib/ai/callModel";
import { firstJson } from "@/lib/ai/text";
import { generatedPatterns, globToRegExp } from "@/lib/context";
import { buildRepoContext } from "@/lib/context/fetch";
import { extractCodeRefs, keywords } from "@/lib/coordination/similarity";
import { PICK_SCHEMA, REPORT_SCHEMA, SYSTEM, pickPrompt, reportPrompt, type Subject } from "./prompt";
import type { Stage } from "./jobs";
import { FILE_CHARS, FIRST_FILES, MORE_FILES, QUICK_CHARS, QUICK_FILE_CHARS, TOTAL_CHARS, rankFiles, readable, toSource, type Kind, type SourceFile, type TreeFile } from "./select";
import { addedLines, verifyReport } from "./verify";

/** What is analysed, pinned to a commit. Cheap: used to find a saved report before spending anything. */
export async function resolveTarget(octokit: Octokit, owner: string, repo: string, kind: Kind, number: number | null) {
    if (kind === "pr") {
        const { data } = await octokit.pulls.get({ owner, repo, pull_number: number! });
        return { repo: data.base.repo.full_name, sha: data.head.sha, version: data.updated_at, title: data.title, body: data.body ?? "", description: data.base.repo.description };
    }
    const { data: meta } = await octokit.repos.get({ owner, repo });
    const [{ data: branch }, issue] = await Promise.all([
        octokit.repos.getBranch({ owner, repo, branch: meta.default_branch }),
        kind === "issue" ? octokit.issues.get({ owner, repo, issue_number: number! }).then((r) => r.data) : null,
    ]);
    if (issue?.pull_request) throw new AiError(400, "That number is a pull request, not an issue.");
    return { repo: meta.full_name, sha: branch.commit.sha, version: issue?.updated_at ?? "", title: issue?.title ?? "", body: issue?.body ?? "", description: meta.description };
}
export type Target = Awaited<ReturnType<typeof resolveTarget>>;

/** Where a finished report is kept: per person, commit and model, so nobody is shown a report another person's model wrote. */
export function savedKey(username: string, key: StoredKey, at: { repo: string; sha: string; version: string }, kind: Kind, number: number | null, quick: boolean): string {
    return `ai2:${username}:${at.repo}@${at.sha}:${kind}${number ?? ""}:${at.version}:${key.provider}/${key.model ?? ""}${key.baseUrl ? `@${key.format}:${key.baseUrl}` : ""}${quick ? ":quick" : ""}`.toLowerCase();
}

async function readAll(octokit: Octokit, owner: string, repo: string, files: TreeFile[], budget: number, perFile = FILE_CHARS): Promise<SourceFile[]> {
    const out: SourceFile[] = [];
    let left = budget;
    for (let i = 0; i < files.length && left > 500; i += 8) {
        const texts = await Promise.all(files.slice(i, i + 8).map((f) =>
            octokit.git.getBlob({ owner, repo, file_sha: f.sha }).then((r) => Buffer.from(r.data.content, "base64").toString("utf8")).catch((e) => {
                if (e?.status === 403 || e?.status === 429) throw e; // rate limit: stop, don't report on half the files
                return null;
            })));
        texts.forEach((text, k) => {
            const source = text === null || left <= 500 ? null : toSource(files[i + k].path, text, Math.min(left, perFile));
            if (!source) return;
            left -= source.lines.reduce((n, l) => n + l.length + 1, 0);
            out.push(source);
        });
    }
    return out;
}

export type SavedReport = Awaited<ReturnType<typeof analyse>>;

export interface RunOptions { /** One request, fewer files. */ quick?: boolean; progress?: (stage: Stage) => void }

export async function analyse(octokit: Octokit, key: StoredKey, viewer: string, kind: Kind, number: number | null, target: Target, { quick = false, progress = () => {} }: RunOptions = {}) {
    progress("finding");
    const total = quick ? QUICK_CHARS : TOTAL_CHARS;
    const [owner, repo] = target.repo.split("/");
    const [ctx, { data: tree }, changes, comments] = await Promise.all([
        buildRepoContext(octokit, owner, repo, viewer),
        octokit.git.getTree({ owner, repo, tree_sha: target.sha, recursive: "1" }),
        kind === "pr" ? octokit.pulls.listFiles({ owner, repo, pull_number: number!, per_page: 100 }).then((r) => r.data) : [],
        kind === "repo" ? [] : octokit.issues.listComments({ owner, repo, issue_number: number!, per_page: 30 }).then((r) => r.data).catch(() => []),
    ]);
    const files: TreeFile[] = tree.tree.filter((t) => t.type === "blob" && t.path && t.sha).map((t) => ({ path: t.path!, size: t.size ?? 0, sha: t.sha! }));
    const paths = new Set(files.map((f) => f.path));
    if (!files.length) throw new AiError(422, "This repository has no files to read.");

    const words = `${target.title}\n${target.body}\n${comments.map((c) => c.body ?? "").join("\n")}`;
    const refs = extractCodeRefs(words);
    const mentioned = refs.paths.flatMap((p) => (paths.has(p) ? [p] : files.filter((f) => f.path.endsWith(`/${p}`)).slice(0, 3).map((f) => f.path)));
    const attributes = files.find((f) => f.path === ".gitattributes");
    const patterns = attributes ? generatedPatterns((await readAll(octokit, owner, repo, [attributes], FILE_CHARS))[0]?.lines.join("\n") ?? "").map(globToRegExp) : [];
    const generated = (path: string) => patterns.some((p) => p.test(path));

    const ranked = rankFiles({
        kind, files, mentioned, changed: changes.map((c) => c.filename), generated,
        words: kind === "repo" ? [] : [...keywords(`${target.title} ${target.title} ${target.body.slice(0, 2000)}`, 8), ...refs.symbols],
    });
    if (!ranked.length) throw new AiError(422, "This repository has no source files that can be read.");

    // Patches get at most a quarter of the budget; the changed files themselves are read too.
    let patchLeft = total / 4;
    const patches = changes.filter((c) => c.patch && readable(c.filename) && !generated(c.filename)).flatMap((c) => {
        const patch = c.patch!.slice(0, Math.min(patchLeft, FILE_CHARS));
        patchLeft -= patch.length;
        return patch ? [{ path: c.filename, status: c.status, patch }] : [];
    });
    const subject: Subject = {
        kind, repo: target.repo, description: target.description, title: target.title, body: target.body, patches,
        comments: comments.filter((c) => c.user?.type !== "Bot").map((c) => ({ author: c.user?.login ?? "ghost", body: c.body ?? "" })),
        folders: ctx.map.folders.map((f) => ({ path: f.path, purpose: f.purpose })),
        commands: ctx.map.commands.map((c) => c.command),
    };

    const first = ranked.slice(0, FIRST_FILES);
    const budget = total - patches.reduce((n, p) => n + p.patch.length, 0);
    let base: SourceFile[];
    let more: SourceFile[] = [];
    const rest = quick ? [] : ranked.slice(FIRST_FILES, FIRST_FILES + 1500);
    if (rest.length) {
        progress("choosing");
        // The first files are read whatever the model picks, so both happen at once.
        let answer: { text: string };
        [base, answer] = await Promise.all([
            readAll(octokit, owner, repo, first, budget * 0.6),
            callModel(key, { system: SYSTEM, prompt: pickPrompt(subject, first.map((f) => f.path), rest.map((f) => f.path)), schema: PICK_SCHEMA, maxTokens: 8000, effort: "low" }),
        ]);
        const wanted = (firstJson(answer.text) as { files?: unknown } | null)?.files;
        const known = new Map(rest.map((f) => [f.path, f]));
        let chosen = Array.isArray(wanted) ? [...new Set(wanted)].flatMap((p) => known.get(p as string) ?? []).slice(0, MORE_FILES) : [];
        // An unusable list is not fatal: read the next files by rank instead.
        if (!chosen.length) chosen = rest.slice(0, MORE_FILES);
        progress("reading");
        more = await readAll(octokit, owner, repo, chosen, budget - base.reduce((n, f) => n + f.lines.reduce((m, l) => m + l.length + 1, 0), 0));
    } else {
        progress("reading");
        base = await readAll(octokit, owner, repo, first, budget, quick ? QUICK_FILE_CHARS : FILE_CHARS);
    }
    const read = [...base, ...more];
    if (!read.length) throw new AiError(422, "None of the source files could be read.");

    progress("writing");
    const { text, model } = await callModel(key, {
        system: SYSTEM, prompt: reportPrompt(subject, read, undefined, quick), schema: REPORT_SCHEMA,
        ...(quick ? { maxTokens: 16000, effort: "low" as const } : { maxTokens: 32000 }), timeoutMs: 8 * 60_000,
    });
    const report = verifyReport(firstJson(text), {
        files: read, paths, repo: target.repo, sha: target.sha,
        added: new Map(changes.map((c) => [c.filename, addedLines(c.patch ?? "")])),
    });
    if (!report) throw new AiError(502, "The AI answer had nothing that could be checked against the code. Try again or pick another model.");
    return {
        report, quick, kind, number, repo: target.repo, sha: target.sha, version: target.version, model, provider: key.provider, generatedAt: new Date().toISOString(),
        coverage: {
            files: read.map((f) => ({ path: f.path, clipped: f.clipped })),
            readable: ranked.length,
            total: files.length,
            // GitHub cuts very large trees, and lists at most 100 changed files here.
            partial: Boolean(tree.truncated) || changes.length === 100,
        },
    };
}
