import type { Octokit } from "@octokit/rest";
import { MINUTE, cached } from "@/lib/github/services";
import { fetchLearningPrs } from "@/lib/learning/fetch";

/** The key holds the login, so account deletion clears it. */
export const learningPrs = (octokit: Octokit, login: string, fresh = false) =>
    cached(`learning:${login}`.toLowerCase(), 15 * MINUTE, () => fetchLearningPrs(octokit, login), fresh);
