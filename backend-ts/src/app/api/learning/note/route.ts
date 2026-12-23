/**
 * PUT /api/learning/note { repo, number, learned, different, themes }
 * Saves your private note on one pull request, with your theme corrections.
 * Sending everything empty removes it.
 */
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { cleanNote } from "@/lib/learning/rules";
import { saveNote } from "@/lib/learning/store";

export async function PUT(request: NextRequest) {
    const { user, error } = await requireAuth(request);
    if (error) return error;
    const note = cleanNote(await request.json().catch(() => null));
    if (!note.ok) return NextResponse.json({ error: note.error }, { status: 400 });
    try {
        return NextResponse.json({ note: await saveNote(user!.id, note.value) });
    } catch (e) {
        console.error("[learning] save failed", e instanceof Error ? e.message : e);
        return NextResponse.json({ error: "Could not save your note. Try again." }, { status: 503 });
    }
}
