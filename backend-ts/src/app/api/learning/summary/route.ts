/**
 * POST /api/learning/summary { repo, number }
 * Optional: sums up the review of one of your pull requests with your own AI
 * key. Not stored. 412 without a key, 422 when there is no feedback to read.
 */
import { NextRequest, NextResponse } from "next/server";
import { loadKey } from "@/lib/ai/byok";
import { AiError, callModel } from "@/lib/ai/callModel";
import { githubError, withGitHub } from "@/lib/github/route-helpers";
import { noteKey, type LearningPr } from "@/lib/learning/rules";
import { SUMMARY_SCHEMA, SUMMARY_SYSTEM, readSummary, summaryPrompt } from "@/lib/learning/summary";
import { learningPrs } from "../data";

/** One at a time per person, so a double click doesn't pay twice. */
const running = new Set<string>();
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(request: NextRequest) {
    const gh = await withGitHub(request);
    if ("error" in gh) return gh.error;
    const body = await request.json().catch(() => null);
    if (typeof body?.repo !== "string" || !Number.isSafeInteger(body?.number)) return fail("Send { repo, number }", 400);
    const key = await loadKey(gh.user.id);
    if (!key) return fail("Add your own AI key in Settings to use this.", 412);

    let pr: LearningPr | undefined;
    try {
        pr = (await learningPrs(gh.octokit, gh.user.username)).find((p) => noteKey(p.repo, p.number) === noteKey(body.repo, body.number));
    } catch (err) {
        return githubError(err, "learning record");
    }
    if (!pr) return fail("That pull request is not in your learning record.", 404);
    if (!pr.feedback.length) return fail("There are no review comments to summarise.", 422);
    if (running.has(gh.user.id)) return fail("A summary is already being written.", 429);
    running.add(gh.user.id);
    try {
        const { text, model } = await callModel(key, { system: SUMMARY_SYSTEM, prompt: summaryPrompt(pr), schema: SUMMARY_SCHEMA, maxTokens: 4000 });
        const summary = readSummary(text, pr);
        if (!summary) return fail("The model's answer could not be read. Try again.", 502);
        return NextResponse.json({ ...summary, model }, { headers: { "Cache-Control": "private, no-store" } });
    } catch (e) {
        if (e instanceof AiError) return fail(e.message, e.status);
        console.error("[learning] summary failed", e instanceof Error ? e.message : e);
        return fail("Your AI provider did not answer. Try again.", 502);
    } finally {
        running.delete(gh.user.id);
    }
}
