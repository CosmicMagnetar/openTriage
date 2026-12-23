/** Reads the signed-in user's latest pull requests, their files and review comments from GitHub. */
import type { Octokit } from "@octokit/rest";
import type { Feedback, LearningPr } from "./rules";

/** Latest pull requests looked at, and how many GitHub returns per request. */
export const PR_LIMIT = 60;
const PAGE = 20;
/** Long comments are cut: the page links to the full one. */
const BODY_CHARS = 1200;

type Actor = { login: string; __typename: string } | null;
interface Comment { id: string; body: string; url: string; createdAt: string; path: string; author: Actor }
export interface RawLearningPr {
    number: number; title: string; url: string; state: "OPEN" | "CLOSED" | "MERGED";
    createdAt: string; mergedAt: string | null; closedAt: string | null; changedFiles: number;
    repository: { nameWithOwner: string };
    files: { nodes: Array<{ path: string } | null> } | null;
    reviews: { nodes: Array<{ id: string; state: string; body: string; url: string; submittedAt: string | null; author: Actor } | null> } | null;
    reviewThreads: { nodes: Array<{ comments: { nodes: Array<Comment | null> } } | null> } | null;
}

const QUERY = `query($q: String!, $after: String) {
    search(type: ISSUE, query: $q, first: ${PAGE}, after: $after) {
        pageInfo { hasNextPage endCursor }
        nodes { ... on PullRequest {
            number title url state createdAt mergedAt closedAt changedFiles
            repository { nameWithOwner }
            files(first: 100) { nodes { path } }
            reviews(first: 30) { nodes { id state body url submittedAt author { login __typename } } }
            reviewThreads(first: 50) { nodes { comments(first: 1) { nodes { id body url createdAt path author { login __typename } } } } }
        } }
    }
}`;

const isBot = (a: Actor) => a?.__typename === "Bot" || /\[bot\]$/i.test(a?.login ?? "");

export function toLearningPr(raw: RawLearningPr, login: string): LearningPr {
    const mine = (a: Actor) => a?.login.toLowerCase() === login.toLowerCase();
    // A deleted account has no author; it was still a person.
    const base = (a: Actor) => ({ author: a?.login ?? "ghost", bot: isBot(a) });
    const reviews = (raw.reviews?.nodes ?? []).filter((r) => r !== null && !mine(r.author) && r.state !== "PENDING");
    const comments = (raw.reviewThreads?.nodes ?? []).flatMap((t) => t?.comments.nodes ?? []).filter((c) => c !== null && !mine(c.author));
    const feedback: Feedback[] = [
        // A bot's review text is a summary or a notice ("unable to review"), not a request. Its code comments are kept.
        ...reviews.filter((r) => r!.body.trim() && (r!.state === "CHANGES_REQUESTED" || r!.state === "COMMENTED") && !isBot(r!.author))
            .map((r) => ({ id: r!.id, ...base(r!.author), body: r!.body.slice(0, BODY_CHARS), path: null, url: r!.url, at: r!.submittedAt ?? raw.createdAt })),
        ...comments.filter((c) => c!.body.trim())
            .map((c) => ({ id: c!.id, ...base(c!.author), body: c!.body.slice(0, BODY_CHARS), path: c!.path, url: c!.url, at: c!.createdAt })),
    ];
    return {
        repo: raw.repository.nameWithOwner, number: raw.number, title: raw.title, url: raw.url,
        state: raw.state.toLowerCase() as LearningPr["state"], createdAt: raw.createdAt, endedAt: raw.mergedAt ?? raw.closedAt,
        files: (raw.files?.nodes ?? []).flatMap((f) => (f ? [f.path] : [])), fileCount: raw.changedFiles,
        feedback: feedback.sort((a, b) => a.at.localeCompare(b.at)),
        peopleReviewed: [...reviews, ...comments].some((r) => !isBot(r!.author)),
    };
}

interface Page { search: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: Array<RawLearningPr | null> } }

export async function fetchLearningPrs(octokit: Pick<Octokit, "graphql">, login: string): Promise<LearningPr[]> {
    const out: LearningPr[] = [];
    let after: string | null = null;
    while (out.length < PR_LIMIT) {
        const { search }: Page = await octokit.graphql<Page>(QUERY, { q: `is:pr author:${login} sort:created-desc`, after });
        for (const n of search.nodes) if (n?.number) out.push(toLearningPr(n, login));
        if (!search.pageInfo.hasNextPage) break;
        after = search.pageInfo.endCursor;
    }
    return out.slice(0, PR_LIMIT);
}
