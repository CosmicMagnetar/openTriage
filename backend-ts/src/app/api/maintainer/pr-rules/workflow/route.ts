/**
 * GET /api/maintainer/pr-rules/workflow?repo=owner/name
 * The GitHub workflow for your saved PR rules, whether the repo already has it,
 * and a link to GitHub's editor. Read-only: you review and commit the file there.
 * Only for repos you track and can push to.
 */
import { NextRequest, NextResponse } from "next/server";
import { githubError, resolveRepos, validRepo, withGitHub } from "@/lib/github/route-helpers";
import { fetchViewerPermissions } from "@/lib/github/graphql";
import { hasRules } from "@/lib/coordination";
import { WORKFLOW_PATH, githubEditorUrl, rulesWorkflow, workflowStatus } from "@/lib/maintainer/prRulesWorkflow";
import { getGoals } from "@/lib/ranking/store";

export async function GET(request: NextRequest) {
    const g = await withGitHub(request);
    if ("error" in g) return g.error;
    const ref = new URL(request.url).searchParams.get("repo") ?? "";
    const [owner, repo, extra] = ref.split("/");
    if (!owner || !repo || extra !== undefined || !validRepo(owner, repo)) return NextResponse.json({ error: "Use ?repo=owner/name" }, { status: 400 });
    try {
        const tracked = (await resolveRepos(request, g.user.id)).some((r) => `${r.owner}/${r.repo}`.toLowerCase() === ref.toLowerCase());
        if (!tracked) return NextResponse.json({ error: "Track this repo first" }, { status: 403 });
        const perms = await fetchViewerPermissions(g.octokit, [{ owner, repo }]);
        if (perms.get(ref.toLowerCase()) !== true) return NextResponse.json({ error: "You need write access to this repo" }, { status: 403 });
        const { goals } = await getGoals(g.user.id);
        if (!hasRules(goals.prRules)) return NextResponse.json({ error: "Choose at least one rule first" }, { status: 400 });

        const { data: meta } = await g.octokit.repos.get({ owner, repo });
        // Not cached: right after a commit the maintainer expects "up to date".
        const existing = await g.octokit.repos.getContent({ owner, repo, path: WORKFLOW_PATH, mediaType: { format: "raw" } })
            .then((r) => String(r.data))
            .catch((err: { status?: number }) => { if (err.status === 404) return null; throw err; });
        const file = rulesWorkflow(goals.prRules);
        const status = workflowStatus(existing, file);
        return NextResponse.json({
            repo: meta.full_name, private: meta.private, archived: meta.archived, path: WORKFLOW_PATH, file, status,
            url: githubEditorUrl(meta.full_name, meta.default_branch, status),
        });
    } catch (err) {
        return githubError(err, "pull request workflow");
    }
}
