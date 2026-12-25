/**
 * POST /api/ai/analysis/ask { repo, kind, number?, quick?, sha, version, question, history? }
 * A question about a report this person already has, answered with their own AI
 * key. `sha` and `version` come from that report. Answers are not stored.
 * 410 the report is no longer saved · 412 no key · 429 one is already running.
 */
import { NextRequest, NextResponse } from "next/server";
import { loadKey } from "@/lib/ai/byok";
import { AiError } from "@/lib/ai/callModel";
import { MAX_QUESTION, answer, readHistory } from "@/lib/analysis/ask";
import { savedKey, type SavedReport } from "@/lib/analysis/run";
import type { Kind } from "@/lib/analysis/select";
import { githubError, validRepo, withGitHub } from "@/lib/github/route-helpers";
import { MINUTE, cached } from "@/lib/github/services";

const KINDS: Kind[] = ["repo", "issue", "pr"];
/** One at a time per person, so a double click doesn't pay twice. */
const running = new Set<string>();
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(request: NextRequest) {
    const g = await withGitHub(request);
    if ("error" in g) return g.error;
    const body = await request.json().catch(() => null);
    const [owner, repo, extra] = String(body?.repo ?? "").split("/");
    const kind = body?.kind as Kind;
    const number = kind === "repo" ? null : Number(body?.number);
    const question = typeof body?.question === "string" ? body.question.trim() : "";
    if (!owner || !repo || extra !== undefined || !validRepo(owner, repo) || !KINDS.includes(kind) || (number !== null && !(Number.isSafeInteger(number) && number > 0))
        || !/^[a-f0-9]{7,64}$/.test(String(body?.sha)) || !question || question.length > MAX_QUESTION) {
        return fail(`Send a report's repo, kind, number, sha and version, and a question of up to ${MAX_QUESTION} characters.`, 400);
    }
    const gone = () => new AiError(410, "This report is no longer saved, or you changed your AI model since. Run it again, then ask.");
    const key = await loadKey(g.user.id);
    if (!key) return fail("Add your AI key in Settings to use this.", 412);
    if (running.has(g.user.id)) return fail("Your last question is still being answered.", 429);
    running.add(g.user.id);
    try {
        if (typeof body.version !== "string") throw gone(); // saved before questions existed
        // Only ever this person's own report: their username is part of the key.
        const saved = await cached<SavedReport>(savedKey(g.user.username, key, { repo: `${owner}/${repo}`, sha: body.sha, version: body.version }, kind, number, body.quick === true),
            30 * 24 * 60 * MINUTE, () => Promise.reject(gone()));
        return NextResponse.json(await answer(g.octokit, key, saved, question, readHistory(body.history)), { headers: { "Cache-Control": "private, no-store" } });
    } catch (err) {
        if (err instanceof AiError) return fail(err.message, err.status);
        return githubError(err, "answer");
    } finally {
        running.delete(g.user.id);
    }
}
