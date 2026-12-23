/**
 * DELETE /api/me { confirm: "<your GitHub username>" }
 * Deletes the signed-in user's account and everything stored about them, and
 * asks GitHub to revoke OpenTriage's access. Cannot be undone.
 */
import { NextRequest, NextResponse } from "next/server";
import { syncReplica } from "@/db";
import { deleteAccount, revokeGitHubGrant, type AccountDb } from "@/lib/account/delete";
import { forgetKey } from "@/lib/ai/byok";
import { requireAuth } from "@/lib/auth";
import { forgetUser } from "@/lib/github/services";
import { syncDb } from "@/lib/opportunities/remoteDb";
import { forgetGoals } from "@/lib/ranking/store";

export async function DELETE(request: NextRequest) {
    const { user, error } = await requireAuth(request);
    if (error) return error;
    const body = await request.json().catch(() => ({}));
    if (typeof body?.confirm !== "string" || body.confirm.trim().toLowerCase() !== user!.username.toLowerCase()) {
        return NextResponse.json({ error: "Type your GitHub username to confirm" }, { status: 400 });
    }
    try {
        await deleteAccount(syncDb() as unknown as AccountDb, user!);
    } catch (e) {
        console.error("[account] delete failed", e instanceof Error ? e.message : e);
        return NextResponse.json({ error: "Nothing was deleted. Please try again." }, { status: 500 });
    }
    forgetGoals(user!.id);
    forgetKey(user!.id);
    forgetUser(user!);
    // Only after the data is gone: a failed delete must leave a working sign-in to retry with.
    const githubRevoked = await revokeGitHubGrant(user!.githubAccessToken);
    await syncReplica().catch(() => { /* the replica catches up on its own interval */ });
    return NextResponse.json({ deleted: true, githubRevoked });
}
