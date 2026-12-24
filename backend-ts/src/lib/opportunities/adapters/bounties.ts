/**
 * Open bounty issues (Algora's "💎 Bounty", "💰 Bounty" and plain "bounty"
 * labels), grouped per repo, with the newest issues and their amounts listed.
 */
import type { Program } from "@/lib/programs";

export interface BountyIssue { html_url: string; title: string; repository_url: string; labels: { name: string }[]; created_at: string }

/** Label searches the sync runs (GitHub label search is case-insensitive). */
export const BOUNTY_LABELS = ['"💎 Bounty"', '"💰 Bounty"', "bounty"];

const repoOf = (i: BountyIssue) => i.repository_url.replace("https://api.github.com/repos/", "");

/** "$1,500", "$50", "$2k", "500 USD" from labels first, then the title. */
export function bountyAmount(i: Pick<BountyIssue, "labels" | "title">): string | null {
    const find = (s: string) => s.match(/\$\s?\d[\d,]*(?:\.\d+)?\s?[kK]?\b/)?.[0]?.replace(/\s/g, "")
        ?? s.match(/\b\d[\d,]*\s?(?:USD|usd)\b/)?.[0]?.replace(/\s?usd$/i, "").replace(/^/, "$") ?? null;
    for (const l of i.labels) {
        const a = find(l.name);
        if (a) return a;
    }
    return find(i.title);
}

/** What we check about a repo before listing its bounties. */
export interface BountyRepo {
    stars: number;
    createdAt: string;
    /** The most recently updated closed pull requests (up to 50). */
    closedPRs: { merged_at: string | null }[];
}

const MIN_STARS = 20;
const MIN_AGE_DAYS = 90;
const DAYS = (from: string, today: string) => (Date.parse(today) - Date.parse(from)) / 86_400_000;

/** Day the repo last merged a pull request, or null. */
export function lastMerge(repo: BountyRepo): string | null {
    return repo.closedPRs.map((p) => p.merged_at).filter((d): d is string => !!d).sort().pop()?.slice(0, 10) ?? null;
}

/**
 * Why a repo's bounties should not be listed, or null when they look real.
 * A bounty is only worth someone's time if the repo actually merges work, so
 * this looks at merged pull requests, not at stars or pushes (both are easy to fake).
 */
export function bountyRepoProblem(repo: BountyRepo, today: string, minStars = MIN_STARS): string | null {
    if (repo.stars < minStars) return "too few stars";
    if (DAYS(repo.createdAt, today) < MIN_AGE_DAYS) return "repo is newer than 90 days";
    const merged = lastMerge(repo);
    if (!merged) return "no recently merged pull requests";
    if (DAYS(merged, today) > 90) return "nothing merged in 90 days";
    const accepted = repo.closedPRs.filter((p) => p.merged_at).length;
    if (repo.closedPRs.length >= 50 && accepted / repo.closedPRs.length < 0.05) return "almost every pull request is closed unmerged";
    return null;
}

/** The parts of a GitHub repository search result we use. */
export interface RepoFacts {
    full_name: string;
    private: boolean;
    archived: boolean;
    stargazers_count: number;
    created_at: string;
    license: { spdx_id: string | null } | null;
}

/** Searches that look up every repo behind these issues, many repos per search. */
export function bountyRepoQueries(items: BountyIssue[], perSearch = 40): string[] {
    const repos = [...new Set(items.map(repoOf))];
    const out: string[] = [];
    for (let i = 0; i < repos.length; i += perSearch) {
        out.push(`${repos.slice(i, i + perSearch).map((r) => `repo:${r}`).join(" ")} fork:true`);
    }
    return out;
}

/** Open source, active and old enough to be worth reading its pull requests. */
export function bountyCandidate(r: RepoFacts, today: string): boolean {
    const licence = r.license?.spdx_id;
    return !r.private && !r.archived && !!licence && licence !== "NOASSERTION"
        && r.stargazers_count >= MIN_STARS && DAYS(r.created_at, today) >= MIN_AGE_DAYS;
}

/** One opportunity per repo with open bounties; repos that look like bait or are abandoned are dropped. */
export function bountiesToPrograms(items: BountyIssue[], repos: Map<string, BountyRepo>, today: string): Program[] {
    const byRepo = new Map<string, BountyIssue[]>();
    const seen = new Set<string>();
    for (const i of items) {
        if (seen.has(i.html_url)) continue; // same issue found by two label searches
        seen.add(i.html_url);
        const r = repoOf(i);
        const repo = repos.get(r);
        if (!repo || bountyRepoProblem(repo, today)) continue;
        byRepo.set(r, [...(byRepo.get(r) ?? []), i]);
    }
    return [...byRepo.entries()].map(([repo, list]) => {
        const newest = [...list].sort((a, b) => b.created_at.localeCompare(a.created_at));
        const amounts = newest.map(bountyAmount).filter((a): a is string => !!a);
        return {
            id: `bounty-${repo.toLowerCase().replace("/", "--")}`,
            kind: "bounty" as const,
            verification: "official" as const,
            recurring: false,
            name: `Bounties in ${repo}`,
            org: repo.split("/")[0],
            url: `https://github.com/${repo}/issues?q=is%3Aopen+label%3Abounty%2C%22%F0%9F%92%8E+Bounty%22%2C%22%F0%9F%92%B0+Bounty%22`,
            // The issues themselves are listed in `items`; the summary only counts them.
            summary: `${list.length} open issue${list.length > 1 ? "s" : ""} labelled as a bounty. Ask the maintainer how and when it is paid before you start.`,
            tags: ["paid", "bounty", "remote"],
            eligibility: "Anyone; read the repo's bounty rules before starting.",
            stipend: null,
            reward: amounts.length ? `${amounts.slice(0, 3).join(", ")}${amounts.length > 3 ? "…" : ""}` : null,
            rolling: true,
            phases: [],
            source: "https://github.com/search?q=label%3A%22%F0%9F%92%8E+Bounty%22+state%3Aopen&type=issues",
            checkedAt: today,
            repo,
            lastMergedAt: lastMerge(repos.get(repo)!) ?? undefined,
            items: newest.slice(0, 5).map((i) => ({ title: i.title.slice(0, 140), url: i.html_url, amount: bountyAmount(i) })),
        };
    });
}
