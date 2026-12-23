/**
 * GET /api/learning[?fresh=1]
 * The signed-in user's learning record: their own merged or reviewed pull
 * requests, where they worked, what reviewers asked for, whether that came up
 * less later, and their notes. Private to the caller; no login parameter.
 */
import { NextRequest, NextResponse } from "next/server";
import { githubError, wantsFresh, withGitHub } from "@/lib/github/route-helpers";
import { buildLearning, type LearningNote } from "@/lib/learning/rules";
import { getNotes } from "@/lib/learning/store";
import { learningPrs } from "./data";

export async function GET(request: NextRequest) {
    const gh = await withGitHub(request);
    if ("error" in gh) return gh.error;
    let notes: LearningNote[];
    try {
        notes = await getNotes(gh.user.id);
    } catch (e) {
        // Never answer without the notes: an empty box would invite overwriting them.
        console.error("[learning] notes failed", e instanceof Error ? e.message : e);
        return NextResponse.json({ error: "Could not load your notes. Try again." }, { status: 503 });
    }
    try {
        const prs = await learningPrs(gh.octokit, gh.user.username, wantsFresh(request));
        return NextResponse.json(buildLearning(prs, notes), { headers: { "Cache-Control": "private, no-store" } });
    } catch (err) {
        return githubError(err, "learning record");
    }
}
