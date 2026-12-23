/**
 * Pull request rules a maintainer sets once and applies to several repos.
 * Pure. Two users: the queue in Pull requests (this file) and the GitHub
 * workflow a maintainer commits (`lib/maintainer/prRulesWorkflow.ts`), which
 * repeats `bodyEvidence` in plain JavaScript using the PATTERNS and TEXT below.
 * `prRulesWorkflow.test.ts` runs both on the same cases, so they can't drift.
 *
 * Rules judge evidence and effort in the description. They never guess who, or
 * what tool, wrote the code. When unsure a rule passes: a false "missing" costs
 * a contributor more than a miss costs a maintainer.
 */
import { AI_NOTE, TESTED } from "./priority";
import type { PRItem } from "./types";
import { isBot, isMaintainer, isNewcomer, sameLogin } from "./util";

export interface PrRules {
    description: boolean;
    linkedIssue: boolean;
    testing: boolean;
    aiNote: boolean;
    /** Most open PRs a newcomer may have in one repo, or null for no limit. */
    newcomerLimit: number | null;
    /** "owner/name" of the repos the rules apply to. */
    repos: string[];
}

export type RuleId = "description" | "linkedIssue" | "testing" | "aiNote" | "newcomerLimit";

export const DEFAULT_PR_RULES: PrRules = { description: false, linkedIssue: false, testing: false, aiNote: false, newcomerLimit: null, repos: [] };
export const MAX_NEWCOMER_LIMIT = 10;
const MAX_REPOS = 50;

/** Hidden in every request for details, so the queue and the workflow know the author was already asked. */
export const PR_RULES_MARKER = "<!-- opentriage:pr-rules -->";

export function sanitizePrRules(input: unknown): PrRules {
    const r = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
    const limit = typeof r.newcomerLimit === "number" && Number.isFinite(r.newcomerLimit) ? Math.round(r.newcomerLimit) : 0;
    const repos = new Map<string, string>();
    for (const x of Array.isArray(r.repos) ? r.repos : []) {
        if (typeof x === "string" && /^[\w.-]{1,100}\/[\w.-]{1,100}$/.test(x) && !repos.has(x.toLowerCase())) repos.set(x.toLowerCase(), x);
    }
    return {
        description: r.description === true,
        linkedIssue: r.linkedIssue === true,
        testing: r.testing === true,
        aiNote: r.aiNote === true,
        newcomerLimit: limit >= 1 ? Math.min(MAX_NEWCOMER_LIMIT, limit) : null,
        repos: [...repos.values()].slice(0, MAX_REPOS),
    };
}

export const hasRules = (r: PrRules) => r.description || r.linkedIssue || r.testing || r.aiNote || r.newcomerLimit !== null;

export const rulesCover = (r: PrRules, repo: string) => hasRules(r) && r.repos.some((x) => x.toLowerCase() === repo.toLowerCase());

// ---------------------------------------------------------------------------
// What the description shows
// ---------------------------------------------------------------------------

export const MIN_DESCRIPTION = 40;

export const PATTERNS = {
    comment: /<!--[\s\S]*?(?:-->|$)/g,
    heading: /^\s{0,3}#{1,6}\s/,
    /** Template leftovers: an unticked box, a question, or a one or two word label ending in a colon. */
    leftover: /^\s*[-*+]\s+\[ \]|\?[\s*_]*$|^[\s*_>-]*[\w-]+(?:\s[\w-]+)?\s*:[\s*_]*$/,
    tested: TESTED,
    /** "Not tested yet" is honest, but it isn't evidence. */
    notTested: /\b(?:not|never|\w+n['’]t)\s+(?:(?:been|yet|fully|actually)\s+)?(?:test(?:ed|s)?|verified|ran|run)\b/gi,
    testHeading: /\b(?:test\w*|evidence|verif\w*)\b/i,
    nothing: /^\W*(?:none|no|n\/a|na|nothing|tbd|todo)\W*$/i,
    aiNote: AI_NOTE,
    /** Short forms: "AI: none", "I didn't use any AI", "written by hand". */
    aiShort: /\bai\b[^\n:]{0,40}:[ \t*_]*\w|\b(?:use|uses|using)\b.{0,30}\b(?:ai|copilot|chatgpt|claude|llm|gpt|cursor|gemini)\b|\bno llms?\b|\bby hand\b/i,
    aiHeading: /\b(?:ai|llm)\b/i,
    /** GitHub fills its own issue links a moment after opening, and only for the default branch. */
    closes: /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\b:?\s+(?:[\w.-]+\/[\w.-]+)?#\d+|\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\b:?\s+https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/\d+/i,
} as const;

export interface BodyEvidence { description: boolean; closes: boolean; testing: boolean; aiNote: boolean }

/** Reads the author's own words: template headings, hints and unticked boxes don't count. */
export function bodyEvidence(raw: string | null | undefined): BodyEvidence {
    const own: string[] = [];
    let heading = "";
    let testing = false;
    let aiNote = false;
    for (const line of (raw ?? "").replace(PATTERNS.comment, "").split(/\r?\n/)) {
        if (PATTERNS.heading.test(line)) { heading = line; continue; }
        if (!line.trim() || PATTERNS.leftover.test(line)) continue;
        own.push(line.trim());
        // An answer under a matching heading counts, e.g. "## AI use" then "None".
        if (PATTERNS.aiHeading.test(heading)) aiNote = true;
        if (PATTERNS.testHeading.test(heading) && !PATTERNS.nothing.test(line) && !line.replace(PATTERNS.notTested, "").match(/^\W*$/)) testing = true;
    }
    const text = own.join("\n");
    return {
        description: text.length >= MIN_DESCRIPTION,
        closes: PATTERNS.closes.test(text),
        testing: testing || PATTERNS.tested.test(text.replace(PATTERNS.notTested, "")),
        aiNote: aiNote || PATTERNS.aiNote.test(text) || PATTERNS.aiShort.test(text),
    };
}

// ---------------------------------------------------------------------------
// One pull request
// ---------------------------------------------------------------------------

/** Facts the rules need. Safe to cache: changing the rules doesn't change them. */
export interface PrEvidence {
    /** False for drafts, bots and people with a role in the repo. */
    applies: boolean;
    description: boolean;
    linkedIssue: boolean;
    testing: boolean;
    aiNote: boolean;
    newcomer: boolean;
    /** Open PRs in this repo the author opened before this one. */
    olderOpen: number;
    /** When a maintainer or the workflow last asked for details. */
    askedAt: string | null;
}

const asksForDetails = (c: PRItem["comments"][number]) =>
    c.body.includes(PR_RULES_MARKER) && (isMaintainer(c.author) || /^github-actions(\[bot\])?$/.test(c.author.login));

/** `openPRs`: the open PRs loaded for the same repo. */
export function prEvidence(pr: PRItem, openPRs: PRItem[]): PrEvidence {
    const body = bodyEvidence(pr.body);
    return {
        applies: !pr.isDraft && !isBot(pr.author) && !isMaintainer(pr.author),
        description: body.description,
        linkedIssue: pr.closingIssues.length > 0 || body.closes,
        testing: body.testing,
        aiNote: body.aiNote,
        newcomer: isNewcomer(pr.author),
        olderOpen: openPRs.filter((p) => p.number < pr.number && sameLogin(p.author.login, pr.author.login)).length,
        askedAt: pr.comments.filter(asksForDetails).at(-1)?.createdAt ?? null,
    };
}

export function missingRules(e: PrEvidence, rules: PrRules): RuleId[] {
    if (!e.applies) return [];
    const missing: RuleId[] = [];
    if (rules.description && !e.description) missing.push("description");
    if (rules.linkedIssue && !e.linkedIssue) missing.push("linkedIssue");
    if (rules.testing && !e.testing) missing.push("testing");
    if (rules.aiNote && !e.aiNote) missing.push("aiNote");
    if (rules.newcomerLimit !== null && e.newcomer && e.olderOpen >= rules.newcomerLimit) missing.push("newcomerLimit");
    return missing;
}

// ---------------------------------------------------------------------------
// The request for details
// ---------------------------------------------------------------------------

/** `{limit}` becomes the newcomer limit. */
export const TEXT = {
    intro: "Thanks for the pull request! Before a review, this repository asks for a few details that are missing here:",
    items: {
        description: "**Description:** what changes, and why.",
        linkedIssue: "**Linked issue:** add a line like `Fixes #123`. If there is no issue yet, please open one first.",
        testing: "**Test evidence:** the tests you added, or how you checked that it works.",
        aiNote: "**AI use:** a short note on whether AI tools helped. \"None\" is fine.",
        newcomerLimit: "**Open pull requests:** new contributors can have up to {limit} open here at a time. Please finish or close an earlier one first.",
    } satisfies Record<RuleId, string>,
    outro: "You can edit the description to add them.",
    done: "Thanks, the details this repository asks for are all here now.",
};

/** Short names for a PR row: "Missing: linked issue, test evidence". */
export const RULE_LABEL: Record<RuleId, string> = {
    description: "description",
    linkedIssue: "linked issue",
    testing: "test evidence",
    aiNote: "AI-use note",
    newcomerLimit: "over the newcomer limit",
};

export function rulesReply(missing: RuleId[], rules: Pick<PrRules, "newcomerLimit">): string {
    const items = missing.map((id) => `- ${TEXT.items[id].replace("{limit}", String(rules.newcomerLimit))}`);
    const outro = missing.some((id) => id !== "newcomerLimit") ? `\n\n${TEXT.outro}` : "";
    return `${TEXT.intro}\n\n${items.join("\n")}${outro}`;
}

/** What a PR row shows, or null when the rules don't cover it or nothing is missing. */
export function ruleCheck(repo: string, evidence: PrEvidence | undefined, rules: PrRules) {
    if (!evidence || !rulesCover(rules, repo)) return null;
    const missing = missingRules(evidence, rules);
    if (missing.length === 0) return null;
    return {
        missing: missing.map((id) => ({ id, label: RULE_LABEL[id] })),
        askedAt: evidence.askedAt,
        reply: rulesReply(missing, rules),
        marker: PR_RULES_MARKER,
    };
}
