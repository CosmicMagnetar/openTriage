/**
 * POST /api/ai/analysis { repo: "owner/name", kind: "repo"|"issue"|"pr", number?, quick?, fresh?, check?, seen? }
 * A report that reads the code, with the user's own AI key. Every claim links
 * to lines that were checked. Saved per user, commit and model.
 * 200 report · 202 { working, stage } → ask again with check: true · 412 no key.
 * `quick`: one request, fewer files. `seen`: the stage the page shows, so a new one is sent at once.
 * `check` never starts a run, so a restarted server can't spend twice.
 */
import { NextRequest, NextResponse } from "next/server";
import { loadKey } from "@/lib/ai/byok";
import { AiError } from "@/lib/ai/callModel";
import { runJob, type Stage } from "@/lib/analysis/jobs";
import { analyse, resolveTarget } from "@/lib/analysis/run";
import type { Kind } from "@/lib/analysis/select";
import { githubError, validRepo, withGitHub } from "@/lib/github/route-helpers";
import { MINUTE, cached } from "@/lib/github/services";

const KINDS: Kind[] = ["repo", "issue", "pr"];

export async function POST(request: NextRequest) {
    const g = await withGitHub(request);
    if ("error" in g) return g.error;
    const body = await request.json().catch(() => null);
    const [owner, repo, extra] = String(body?.repo ?? "").split("/");
    const kind = body?.kind as Kind;
    const number = kind === "repo" ? null : Number(body?.number);
    if (!owner || !repo || extra !== undefined || !validRepo(owner, repo) || !KINDS.includes(kind) || (number !== null && !(Number.isSafeInteger(number) && number > 0))) {
        return NextResponse.json({ error: "Send { repo: \"owner/name\", kind: \"repo\", \"issue\" or \"pr\", number }" }, { status: 400 });
    }
    const quick = body.quick === true;
    const key = await loadKey(g.user.id);
    if (!key) return NextResponse.json({ needsKey: true, error: "Add your AI key in Settings to use this." }, { status: 412 });

    try {
        // The job is found by what was asked; the saved report by the exact commit.
        const ask = `${g.user.id}:${owner}/${repo}:${kind}:${number ?? ""}${quick ? ":quick" : ""}`.toLowerCase();
        const run = body.check === true ? null : async (progress: (stage: Stage) => void) => {
            const target = await resolveTarget(g.octokit, owner, repo, kind, number);
            const saved = `ai2:${g.user.username}:${target.repo}@${target.sha}:${kind}${number ?? ""}:${target.version}:${key.provider}/${key.model ?? ""}${key.baseUrl ? `@${key.format}:${key.baseUrl}` : ""}${quick ? ":quick" : ""}`.toLowerCase();
            return cached(saved, 30 * 24 * 60 * MINUTE, () => analyse(g.octokit, key, g.user.username, kind, number, target, { quick, progress }), body.fresh === true);
        };
        const result = await runJob(g.user.id, ask, run, undefined, typeof body.seen === "string" ? body.seen : undefined);
        if (result.state === "done") return NextResponse.json(result.value, { headers: { "Cache-Control": "no-store" } });
        if (result.state === "working") return NextResponse.json({ working: true, stage: result.stage }, { status: 202 });
        if (result.state === "busy") return NextResponse.json({ error: "Another report is still running. Wait for it to finish." }, { status: 429 });
        return NextResponse.json({ error: "That run was lost. Start it again." }, { status: 410 });
    } catch (err) {
        if (err instanceof AiError) return NextResponse.json({ error: err.message }, { status: err.status });
        return githubError(err, "analysis");
    }
}
