/**
 * Learning record rules: what a contributor's own pull requests show about
 * where they worked and what reviewers asked for. Pure and without AI.
 *
 * The record says what happened ("came up less"), never what someone learned:
 * that part is the person's own note.
 */
import { isGenerated, isTest } from "@/lib/analysis/select";

export const THEMES = {
    tests: "Tests",
    docs: "Docs and comments",
    naming: "Naming",
    errors: "Error handling",
    types: "Types",
    style: "Code style",
    scope: "Size and scope",
    performance: "Speed and security",
    design: "Design",
    unsorted: "Unsorted",
} as const;
export type Theme = keyof typeof THEMES;
const isTheme = (v: unknown): v is Theme => typeof v === "string" && Object.hasOwn(THEMES, v);

/** One thing a reviewer wrote on the pull request. */
export interface Feedback {
    id: string;
    author: string;
    bot: boolean;
    body: string;
    path: string | null;
    url: string;
    at: string;
}

/** A pull request as read from GitHub. */
export interface LearningPr {
    repo: string;
    number: number;
    title: string;
    url: string;
    state: "merged" | "closed" | "open";
    createdAt: string;
    /** When it was merged or closed. */
    endedAt: string | null;
    files: string[];
    /** All changed files; more than `files` on very large pull requests. */
    fileCount: number;
    feedback: Feedback[];
    /** Someone other than the author, not a bot, reviewed or commented on the code. */
    peopleReviewed: boolean;
}

export interface NoteInput { repo: string; number: number; learned: string; different: string; themes: Record<string, Theme> }
export interface LearningNote extends NoteInput { updatedAt: number }

export interface Area { name: string; files: number }
export type Verdict = "less" | "more" | "same" | "not_enough";
export interface ThemeTrend { theme: Theme; label: string; earlier: number; later: number; verdict: Verdict }
export interface Trend {
    /** Enough reviewed pull requests to compare. */
    ready: boolean;
    reviewed: number;
    needed: number;
    earlierTotal: number;
    laterTotal: number;
    themes: ThemeTrend[];
}

// ---------------------------------------------------------------------------
// Where the work was
// ---------------------------------------------------------------------------

const DOC = /\.(md|mdx|rst|adoc)$|^docs?\//i;

function areaOf(path: string): string {
    if (isTest(path)) return "tests";
    if (DOC.test(path)) return "docs";
    return path.split("/").slice(0, -1).slice(0, 2).join("/") || "project root";
}

export function areasOf(files: string[]): Area[] {
    const count = new Map<string, number>();
    for (const f of files) if (!isGenerated(f)) count.set(areaOf(f), (count.get(areaOf(f)) ?? 0) + 1);
    return [...count].map(([name, n]) => ({ name, files: n })).sort((a, b) => b.files - a.files || a.name.localeCompare(b.name));
}

// ---------------------------------------------------------------------------
// What reviewers asked for
// ---------------------------------------------------------------------------

/** First match wins, so the more specific themes come first. */
const RULES: Array<[Theme, RegExp]> = [
    ["scope", /\bout of scope\b|\bunrelated\b|\bseparate (pr|pull request|commit|change)\b|\bsplit (this|the|it)\b.*\b(pr|pull request|commits?|up)\b|\bsmaller (pr|pull request)s?\b|\b(pr|pull request) is (too|very|quite) (big|large)\b/],
    ["tests", /\b(unit|integration|regression|e2e|snapshot)[- ]tests?\b|\btest (cases?|coverage|files?)\b|\btests\b|\b(add|write|need|needs|missing|include|another|extend|update) (a |the |some |more )*test\b|\bcoverage\b|\bcover\b.*\bcases?\b/],
    ["docs", /\bdocs?\b|\bdocumentation\b|\breadme\b|\bchangelog\b|\b(doc|js)strings?\b|\bjsdoc\b|\b(add|update|write|needs?|missing) (a |the |some )*comments?\b|\bcomment (explaining|describing|to explain)\b|\bdocument (this|the|that|why|how)\b|\btypos?\b/],
    ["naming", /\brenam(e|ed|ing)\b|\bnaming\b|\b(better|clearer|descriptive|confusing|misleading|consistent|different) names?\b|\b(function|variable|method|class|file|this) name\b/],
    ["performance", /\bperformance\b|\bslow(er)?\b|\bn\s?\+\s?1\b|\bmemory leak\b|\bexpensive\b|\bo\(n|\binjection\b|\bxss\b|\bcsrf\b|\bsaniti[sz]e\b|\bsecurity\b|\bvulnerab|\bhard-?coded (secret|token|password|key)\b/],
    ["types", /\btype (annotations?|hints?|safety|guard|errors?|assertion)\b|\b(return|parameter|stricter|proper|correct|narrower) types?\b|(\buse|\bavoid|\bof|\bas|:) `?any`?(?=\W|$)(?! (other|more|of|case|way))|\btypescript\b|\bgenerics?\b|\btyped\b/],
    ["style", /\blint(er|ing)?\b|\bprettier\b|\beslint\b|\bformatt(ing|er|ed)\b|\bindent(ation|ed)?\b|\bwhitespace\b|\btrailing (space|comma|newline)s?\b|\bsemicolons?\b|\b(code )?style ?guide\b|\bcode style\b|\bunused (import|variable)s?\b/],
    ["errors", /\berror[- ]handling\b|\bhandle\b.*\b(errors?|failures?|exceptions?|null|undefined|empty|missing|timeouts?)\b|\bexceptions?\b|\btry\s?\/\s?catch\b|\b(un)?caught\b|\bcatch\b|\bthrows?\b|\bnull\b|\bundefined\b|\bedge cases?\b|\bwhat (happens )?if\b|\bfail(s|ed)? silently\b|\bfallback\b/],
    ["design", /\bduplicat(e|es|ed|ion)\b|\brepeated (code|function|logic)\b|\bre-?use\b|\bextract\b|\brefactor(ing)?\b|\babstraction\b|\bsimplif(y|ied)\b|\bhelpers?\b|\balready (have|exists?)\b|\bexisting (function|util|utility|component|method|pattern)\b|\barchitecture\b|\bdecoupl|\bcoupling\b/],
];

/** The reviewer's own words: no code blocks, suggestions, HTML comments, quoted replies or link addresses. */
export function ownWords(body: string): string {
    return body.replace(/```[\s\S]*?(```|$)/g, " ").replace(/<!--[\s\S]*?-->/g, " ").replace(/https?:\/\/[^\s)>\]]+/g, " ")
        .split("\n").filter((l) => !/^\s*>/.test(l)).join("\n").trim();
}

/** `path` is the file the comment is on: an otherwise unclear comment on a docs file is about the docs. */
export function themeOf(body: string, path: string | null = null): Theme {
    const text = ownWords(body).toLowerCase().replace(/\s+/g, " ");
    return RULES.find(([, re]) => re.test(text))?.[0] ?? (path && DOC.test(path) ? "docs" : "unsorted");
}

const PRAISE = /^\W*(nice|great|good|love|lgtm|thanks|thank you|awesome|perfect|looks good|well done|neat|cool)\b/i;
const REQUEST = /\?|\b(but|please|could|should|can you|need|needs|missing|however|nit|consider|instead|maybe|must|fix)\b/i;

/** Short thanks with no request in it: not something the reviewer asked for. */
export function isPraise(body: string): boolean {
    const text = ownWords(body);
    return text.length <= 160 && PRAISE.test(text) && !REQUEST.test(text);
}

// ---------------------------------------------------------------------------
// Did the same feedback come up less?
// ---------------------------------------------------------------------------

/** Reviewed pull requests needed on each side of the comparison. */
export const MIN_SIDE = 3;

function verdictOf(earlier: number, later: number, earlierTotal: number, laterTotal: number): Verdict {
    if (Math.min(earlierTotal, laterTotal) < MIN_SIDE || earlier + later < 2) return "not_enough";
    const before = earlier / earlierTotal;
    const after = later / laterTotal;
    if (earlier >= 2 && after <= before / 2) return "less";
    if (later >= 2 && before <= after / 2) return "more";
    return "same";
}

/** One entry per pull request that people reviewed; repeats of a theme inside one count once. */
export function trendOf(items: Array<{ at: string; themes: Theme[] }>): Trend {
    const sorted = [...items].sort((a, b) => a.at.localeCompare(b.at));
    const half = Math.floor(sorted.length / 2);
    const early = sorted.slice(0, half);
    const late = sorted.slice(half);
    const count = (list: typeof sorted, t: Theme) => list.filter((i) => i.themes.includes(t)).length;
    const themes = (Object.keys(THEMES) as Theme[])
        .filter((t) => t !== "unsorted" && sorted.some((i) => i.themes.includes(t)))
        .map((theme) => {
            const earlier = count(early, theme);
            const later = count(late, theme);
            return { theme, label: THEMES[theme], earlier, later, verdict: verdictOf(earlier, later, early.length, late.length) };
        })
        .sort((a, b) => b.earlier + b.later - (a.earlier + a.later));
    return {
        ready: half >= MIN_SIDE, reviewed: sorted.length, needed: MIN_SIDE * 2,
        earlierTotal: early.length, laterTotal: late.length, themes,
    };
}

// ---------------------------------------------------------------------------
// The record
// ---------------------------------------------------------------------------

export const noteKey = (repo: string, number: number) => `${repo.toLowerCase()}#${number}`;

export function buildLearning(all: LearningPr[], notes: LearningNote[]) {
    const byKey = new Map(notes.map((n) => [noteKey(n.repo, n.number), n]));
    const seen = new Map<string, Set<string>>();
    const prs = all
        .filter((p) => p.state === "merged" || p.peopleReviewed || p.feedback.length > 0)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .map((p) => {
            const repo = p.repo.toLowerCase();
            const before = seen.get(repo);
            const areas = areasOf(p.files).map((a) => ({ ...a, isNew: Boolean(before && !before.has(a.name)) }));
            seen.set(repo, new Set([...(before ?? []), ...areas.map((a) => a.name)]));
            const note = byKey.get(noteKey(p.repo, p.number));
            const { feedback, files, ...rest } = p;
            return {
                ...rest, filesRead: files.length, areas,
                asked: feedback.filter((f) => !f.bot && !isPraise(f.body)).map((f) => {
                    const own = note && Object.hasOwn(note.themes, f.id) ? note.themes[f.id] : null;
                    return { ...f, theme: own ?? themeOf(f.body, f.path), corrected: own !== null };
                }),
                fromBots: feedback.filter((f) => f.bot),
                note: note ? { learned: note.learned, different: note.different, themes: note.themes, updatedAt: note.updatedAt } : null,
            };
        });
    const trend = trendOf(prs.filter((p) => p.peopleReviewed).map((p) => ({ at: p.createdAt, themes: p.asked.map((a) => a.theme) })));
    return { trend, themes: THEMES, prs: prs.reverse() };
}
export type LearningRecord = ReturnType<typeof buildLearning>;

// ---------------------------------------------------------------------------
// Notes
// ---------------------------------------------------------------------------

export const NOTE_MAX = 2000;
const REPO = /^[\w.-]{1,100}\/[\w.-]{1,100}$/;

/** Checks a note from the browser. Too long is an error: cutting someone's words would lose them. */
export function cleanNote(input: unknown): { ok: true; value: NoteInput } | { ok: false; error: string } {
    const i = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
    const no = (error: string) => ({ ok: false as const, error });
    if (typeof i.repo !== "string" || !REPO.test(i.repo)) return no("repo must look like owner/repo");
    if (!Number.isSafeInteger(i.number) || (i.number as number) < 1) return no("number must be a pull request number");
    if (typeof i.learned !== "string" || typeof i.different !== "string") return no("learned and different must be text");
    const learned = i.learned.trim();
    const different = i.different.trim();
    if (learned.length > NOTE_MAX || different.length > NOTE_MAX) return no(`Keep each note under ${NOTE_MAX} characters.`);
    const themes = Object.entries(i.themes && typeof i.themes === "object" ? i.themes : {});
    if (themes.length > 100 || themes.some(([id, t]) => id.length > 100 || !isTheme(t))) return no("Unknown theme");
    return { ok: true, value: { repo: i.repo.toLowerCase(), number: i.number as number, learned, different, themes: Object.fromEntries(themes) as Record<string, Theme> } };
}
