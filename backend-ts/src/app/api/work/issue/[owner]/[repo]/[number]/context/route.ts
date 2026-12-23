/**
 * GET /api/work/issue/:owner/:repo/:number/context
 * Understanding: the Context Pack — previous attempts, maintainer notes, likely
 * files + who knows them, related issues, setup steps, a start checklist.
 */
import { NextRequest, NextResponse } from "next/server";
import { buildContextPack, cached } from "@/lib/github/services";
import { githubError, validRepo, wantsFresh, withGitHub } from "@/lib/github/route-helpers";

export async function GET(
    request: NextRequest,
    context: { params: Promise<{ owner: string; repo: string; number: string }> }
) {
    const gh = await withGitHub(request);
    if ("error" in gh) return gh.error;
    const { owner, repo, number } = await context.params;
    const n = Number(number);
    if (!validRepo(owner, repo) || !Number.isInteger(n) || n <= 0) {
        return NextResponse.json({ error: "Invalid issue reference" }, { status: 400 });
    }

    try {
        const pack = await cached(`ctx:${owner}/${repo}#${n}:${gh.user.id}`.toLowerCase(), 10 * 60_000,
            () => buildContextPack(gh.octokit, owner, repo, n), wantsFresh(request));
        if (!pack) return NextResponse.json({ error: "Issue not found" }, { status: 404 });

        return NextResponse.json(pack);
    } catch (err) {
        return githubError(err, "context pack");
    }
}
