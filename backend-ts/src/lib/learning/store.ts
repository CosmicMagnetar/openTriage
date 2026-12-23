/**
 * Learning notes, stored per user in Turso. Private: only the owner's requests
 * read them, and they are removed with the account (`user_id`).
 *
 * Reads go to the primary, not the replica: a note saved a moment ago must
 * show up on every instance, or the next save would bring the old text back.
 */
import { and, eq, sql } from "drizzle-orm";
import { learningNotes } from "@/db/schema";
import { syncDb } from "@/lib/opportunities/remoteDb";
import { cleanNote, type LearningNote, type NoteInput } from "./rules";

let ensured: Promise<void> | null = null;
/** Same table as db/migrations/add_learning_notes.sql, created on first use. */
function ensureTable(): Promise<void> {
    ensured ??= syncDb().run(sql`CREATE TABLE IF NOT EXISTS learning_notes (
        user_id TEXT NOT NULL,
        repo TEXT NOT NULL,
        number INTEGER NOT NULL,
        learned TEXT NOT NULL DEFAULT '',
        different TEXT NOT NULL DEFAULT '',
        themes TEXT NOT NULL DEFAULT '{}',
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (user_id, repo, number)
    )`).then(() => undefined).catch((e) => { ensured = null; throw e; });
    return ensured;
}

function parseThemes(raw: string): unknown {
    try { return JSON.parse(raw); } catch { return {}; }
}

/** Throws when the database can't be read: "no notes" and "couldn't load" must look different. */
export async function getNotes(userId: string): Promise<LearningNote[]> {
    await ensureTable();
    const rows = await syncDb().select().from(learningNotes).where(eq(learningNotes.userId, userId));
    return rows.flatMap((r) => {
        const base = { repo: r.repo, number: r.number, learned: r.learned, different: r.different };
        const note = cleanNote({ ...base, themes: parseThemes(r.themes) });
        // A theme that no longer exists must not hide what the person wrote.
        return [{ ...base, themes: note.ok ? note.value.themes : {}, updatedAt: r.updatedAt }];
    });
}

/** Saves the note, or removes it when nothing is left in it. */
export async function saveNote(userId: string, note: NoteInput): Promise<LearningNote | null> {
    await ensureTable();
    const { repo, number, learned, different } = note;
    if (!learned && !different && !Object.keys(note.themes).length) {
        await syncDb().delete(learningNotes)
            .where(and(eq(learningNotes.userId, userId), eq(learningNotes.repo, repo), eq(learningNotes.number, number)));
        return null;
    }
    const values = { learned, different, themes: JSON.stringify(note.themes), updatedAt: Date.now() };
    await syncDb().insert(learningNotes).values({ userId, repo, number, ...values })
        .onConflictDoUpdate({ target: [learningNotes.userId, learningNotes.repo, learningNotes.number], set: values });
    return { ...note, updatedAt: values.updatedAt };
}
