/**
 * GET /api/work/prs?scope=mine|maintainer[&repos=a/b,c/d][&fresh=1]
 * mine: my open PRs + PRs waiting on my review. maintainer: open PRs in repos I maintain,
 * each with `ruleCheck` when it misses the PR rules I set for that repo.
 */
import { NextRequest, NextResponse } from "next/server";
import { contributorPRs, maintainerPRs } from "@/lib/github/workspace";
import { ruleCheck } from "@/lib/coordination";
import { getGoals } from "@/lib/ranking/store";
import { githubError, resolveRepos, wantsFresh, withGitHub } from "@/lib/github/route-helpers";

export async function GET(request: NextRequest) {
    const gh = await withGitHub(request);
    if ("error" in gh) return gh.error;
    const scope = new URL(request.url).searchParams.get("scope") ?? "mine";
    const fresh = wantsFresh(request);
    try {
        if (scope === "maintainer") {
            const repos = await resolveRepos(request, gh.user.id);
            if (repos.length === 0) return NextResponse.json({ rows: [], repos: [], hint: "Add a repository you maintain." });
            const [list, { goals }] = await Promise.all([maintainerPRs(gh.octokit, gh.user.username, repos, fresh), getGoals(gh.user.id)]);
            const rows = list.rows.map(({ evidence, ...row }) => ({ ...row, ruleCheck: ruleCheck(`${row.owner}/${row.repo}`, evidence, goals.prRules) }));
            return NextResponse.json({ ...list, rows });
        }
        return NextResponse.json(await contributorPRs(gh.octokit, gh.user.username, fresh));
    } catch (err) {
        return githubError(err, "pull requests");
    }
}
