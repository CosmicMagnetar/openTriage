/**
 * Checks every claim a model makes against the source it was given. Pure.
 * A claim stays only if a line it quotes is really in a file that was read.
 * Line numbers come from where the quote is found, not from the model.
 */
import type { SourceFile } from "./select";

export interface Evidence { path: string; start: number; end: number; quote: string; url: string; inDiff: boolean }
export interface Point { text: string; evidence: Evidence[] }
export interface Finding {
    title: string; detail: string; fix: string;
    severity: "high" | "medium" | "low"; confidence: "high" | "medium" | "low";
    category: "bug" | "security" | "tests" | "performance" | "maintainability";
    evidence: Evidence[];
}
export interface Report {
    summary: string;
    sections: Array<{ title: string; points: Point[] }>;
    findings: Finding[];
    steps: Array<{ text: string; path: string | null; isNew: boolean }>;
    tests: string[];
    questions: string[];
    /** Claims removed because their evidence did not check out. */
    dropped: number;
}

export interface VerifyInput {
    files: SourceFile[];
    /** Every path in the repo at this commit. */
    paths: Set<string>;
    repo: string;
    sha: string;
    /** Lines a pull request adds, per file. */
    added?: Map<string, Set<number>>;
}

const squash = (s: string) => s.replace(/\s+/g, " ").trim();
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const list = (v: unknown): Array<Record<string, unknown>> => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);
const strings = (v: unknown, n: number, max: number) => (Array.isArray(v) ? v.map((x) => str(x, max)).filter(Boolean).slice(0, n) : []);
const oneOf = <T extends string>(v: unknown, options: readonly T[], fallback: T): T => (options.includes(v as T) ? (v as T) : fallback);

/** Where a quote is in a file (1-based lines), nearest to the claimed line. Null when it isn't there. */
export function locate(lines: string[], quote: string, near: number): { start: number; end: number } | null {
    const wanted = quote.split("\n").map((l) => squash(l.replace(/^\s*\d+\| ?/, ""))).filter(Boolean);
    // "}" or "return" would match anywhere and prove nothing.
    if (wanted.join("").replace(/[^\p{L}\p{N}]/gu, "").length < 6) return null;
    const have = lines.map((l, i) => ({ n: i + 1, text: squash(l) })).filter((l) => l.text);
    let best: { start: number; end: number } | null = null;
    for (let i = 0; i + wanted.length <= have.length; i++) {
        const ok = wanted.every((w, k) => {
            const text = have[i + k].text;
            if (wanted.length === 1) return text.includes(w);
            return k === 0 ? text.endsWith(w) : k === wanted.length - 1 ? text.startsWith(w) : text === w;
        });
        if (!ok) continue;
        const hit = { start: have[i].n, end: have[i + wanted.length - 1].n };
        if (!best || Math.abs(hit.start - near) < Math.abs(best.start - near)) best = hit;
    }
    return best;
}

/** Lines added by a unified diff, numbered as in the new file. */
export function addedLines(patch: string): Set<number> {
    const added = new Set<number>();
    let n = 0;
    for (const line of patch.split("\n")) {
        const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)/.exec(line);
        if (hunk) n = Number(hunk[1]);
        else if (line.startsWith("+")) added.add(n++);
        else if (!line.startsWith("-") && !line.startsWith("\\")) n++;
    }
    return added;
}

/** Checks evidence against the files that were read, and counts the claims that had none. */
function checker(input: VerifyInput) {
    const files = new Map(input.files.map((f) => [f.path, f]));
    let dropped = 0;
    const check = (v: unknown): Evidence[] => list(v).slice(0, 6).flatMap((e) => {
        const path = str(e.path, 400).replace(/^\.?\//, "");
        const quote = str(e.quote, 1200);
        const file = files.get(path);
        const at = file && locate(file.lines, quote, Number(e.line) || 1);
        if (!file || !at) return [];
        const added = input.added?.get(path);
        let inDiff = false;
        for (let n = at.start; n <= at.end; n++) if (added?.has(n)) inDiff = true;
        const url = `https://github.com/${input.repo}/blob/${input.sha}/${path.split("/").map(encodeURIComponent).join("/")}#L${at.start}${at.end > at.start ? `-L${at.end}` : ""}`;
        return [{ path, ...at, quote: file.lines.slice(at.start - 1, at.end).join("\n").slice(0, 1200), url, inDiff }];
    });
    /** Keep claims that still have evidence, count the rest. */
    const proven = <T extends { evidence: Evidence[] }>(items: T[]) => items.filter((i) => {
        if (i.evidence.length) return true;
        dropped++;
        return false;
    });

    const points = (v: unknown): Point[] => proven(list(v).slice(0, 12).map((p) => ({ text: str(p.text, 900), evidence: check(p.evidence) })).filter((p) => p.text));
    return { check, proven, points, dropped: () => dropped };
}

/** An answer to a question about a report. Null when nothing in it can be shown. */
export interface Answer { points: Point[]; /** What the files read do not settle, or a question back. */ note: string; dropped: number }
export function verifyAnswer(raw: unknown, input: VerifyInput): Answer | null {
    if (!raw || typeof raw !== "object") return null;
    const j = raw as Record<string, unknown>;
    const { points, dropped } = checker(input);
    const answer = { points: points(j.points), note: str(j.note, 900) };
    return answer.points.length || answer.note ? { ...answer, dropped: dropped() } : null;
}

/** Null when the answer has nothing usable. */
export function verifyReport(raw: unknown, input: VerifyInput): Report | null {
    if (!raw || typeof raw !== "object") return null;
    const j = raw as Record<string, unknown>;
    const { check, proven, points, dropped } = checker(input);

    const sections = list(j.sections).slice(0, 8).map((s) => ({
        title: str(s.title, 80),
        points: points(s.points),
    })).filter((s) => s.title && s.points.length);

    const rank = { high: 0, medium: 1, low: 2 };
    const findings = proven(list(j.findings).slice(0, 25).map((f): Finding => ({
        title: str(f.title, 160), detail: str(f.detail, 1500), fix: str(f.fix, 1000),
        severity: oneOf(f.severity, ["high", "medium", "low"], "low"),
        confidence: oneOf(f.confidence, ["high", "medium", "low"], "low"),
        category: oneOf(f.category, ["bug", "security", "tests", "performance", "maintainability"], "maintainability"),
        evidence: check(f.evidence),
    })).filter((f) => f.title && f.detail)).sort((a, b) => rank[a.severity] - rank[b.severity] || rank[a.confidence] - rank[b.confidence]);

    const steps = list(j.steps).slice(0, 15).map((s) => {
        const path = str(s.path, 400).replace(/^\.?\//, "") || null;
        return { text: str(s.text, 800), path, isNew: Boolean(path && !input.paths.has(path)) };
    }).filter((s) => s.text);

    const summary = str(j.summary, 2000);
    if (!summary || (!sections.length && !findings.length && !steps.length)) return null;
    return { summary, sections, findings, steps, tests: strings(j.tests, 12, 500), questions: strings(j.questions, 8, 500), dropped: dropped() };
}
