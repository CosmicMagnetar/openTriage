/**
 * Reads bounties from GitHub with few enough requests to work without a token.
 * Repos are checked many at a time through repository search, which has its own
 * limit. Only repos that pass are then asked for their pull requests, one
 * request each: without a token GitHub allows 60 of those an hour.
 */
import { BOUNTY_LABELS, bountiesToPrograms, bountyCandidate, bountyRepoQueries, type BountyIssue, type BountyRepo, type RepoFacts } from "./adapters/bounties";
import type { Program } from "@/lib/programs";

const API = "https://api.github.com";
type GetJson = (url: string) => Promise<unknown>;

export async function fetchBounties(get: GetJson, today: string): Promise<Program[]> {
    const items: BountyIssue[] = [];
    for (const label of BOUNTY_LABELS) {
        const d = await get(`${API}/search/issues?q=${encodeURIComponent(`label:${label} state:open is:issue`)}&per_page=100&sort=updated`) as { items?: BountyIssue[] };
        items.push(...(d.items ?? []));
    }

    const candidates: RepoFacts[] = [];
    for (const q of bountyRepoQueries(items)) {
        const d = await get(`${API}/search/repositories?q=${encodeURIComponent(q)}&per_page=100`) as { items?: RepoFacts[]; incomplete_results?: boolean };
        // A partial answer would delete good rows; failing keeps the previous ones.
        if (d.incomplete_results) throw new Error("GitHub returned an incomplete repository search");
        candidates.push(...(d.items ?? []).filter((r) => bountyCandidate(r, today)));
    }

    const checked = new Map<string, BountyRepo>();
    let limited: unknown = null;
    const queue = [...candidates];
    await Promise.all(Array.from({ length: 4 }, async () => {
        for (let r = queue.shift(); r && !limited; r = queue.shift()) {
            try {
                const closedPRs = await get(`${API}/repos/${r.full_name}/pulls?state=closed&sort=updated&direction=desc&per_page=50`) as BountyRepo["closedPRs"];
                checked.set(r.full_name, { stars: r.stargazers_count, createdAt: r.created_at, closedPRs });
            } catch (e) {
                // One unreadable repo is skipped; a rate limit would silently empty the list.
                if (/^(403|429) /.test(e instanceof Error ? e.message : "")) limited = e;
            }
        }
    }));
    if (limited) throw limited; // keeps the previous rows
    return bountiesToPrograms(items, checked, today);
}
