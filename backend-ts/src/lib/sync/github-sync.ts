/**
 * GitHub Sync Service
 * 
 * Handles synchronization of issues and PRs from GitHub to the database.
 * Uses ETag caching for efficient API usage (5,000 req/hr limit).
 * Uses Promise.allSettled for resilient parallel fetching.
 */

import { Octokit } from "@octokit/rest";
import { db } from "@/db";
import { issues, repositories, triageData } from "@/db/schema";
import { eq } from "drizzle-orm";
import { v4 as uuidv4 } from "uuid";
import { heuristicTriage } from "@/lib/coordination/triage";
import { GitHubIssue } from "@/lib/types/github";
import { errorStatus } from "@/lib/errors";

// =============================================================================
// Types
// =============================================================================

interface SyncResult {
    repoId: string;
    repoName: string;
    success: boolean;
    created: number;
    updated: number;
    deleted: number;
    skipped: boolean;  // True if 304 Not Modified
    error?: string;
}

interface SyncOptions {
    role?: 'MAINTAINER' | 'CONTRIBUTOR';
    username?: string;  // For contributor-specific filtering
}

// =============================================================================
// Issue Deletion
// =============================================================================

export async function deleteIssue(issueId: string): Promise<void> {
    // Triage data will cascade delete due to foreign key
    await db.delete(triageData).where(eq(triageData.issueId, issueId));
    await db.delete(issues).where(eq(issues.id, issueId));
}

// =============================================================================
// Get Issues for Repository
// =============================================================================

async function getIssuesByRepoId(repoId: string) {
    return db.select({
        id: issues.id,
        githubIssueId: issues.githubIssueId,
        number: issues.number,
        title: issues.title,
        body: issues.body,
        authorName: issues.authorName,
        repoId: issues.repoId,
        repoName: issues.repoName,
        owner: issues.owner,
        repo: issues.repo,
        htmlUrl: issues.htmlUrl,
        state: issues.state,
        isPR: issues.isPR,
        authorAssociation: issues.authorAssociation,
        headSha: issues.headSha,
        updatedAt: issues.updatedAt,
        createdAt: issues.createdAt,
    }).from(issues).where(eq(issues.repoId, repoId));
}

// =============================================================================
// Update Repository ETag
// =============================================================================

async function updateRepositoryEtag(repoId: string, etag: string | null): Promise<void> {
    await db.update(repositories)
        .set({ 
            etag: etag,
            lastSyncedAt: new Date().toISOString()
        })
        .where(eq(repositories.id, repoId));
}

async function getRepositoryEtag(repoId: string): Promise<string | null> {
    const repo = await db.select({ etag: repositories.etag })
        .from(repositories)
        .where(eq(repositories.id, repoId))
        .limit(1);
    return repo[0]?.etag || null;
}

// =============================================================================
// Single Repository Sync (with ETag Caching)
// =============================================================================

async function syncRepository(
    octokit: Octokit,
    repoId: string,
    owner: string,
    repo: string,
    options: SyncOptions = {}
): Promise<SyncResult> {
    const repoName = `${owner}/${repo}`;

    try {
        // Get stored ETag for conditional request
        const storedEtag = await getRepositoryEtag(repoId);
        
        // Build headers for conditional request
        const headers: Record<string, string> = {};
        if (storedEtag) {
            headers['If-None-Match'] = storedEtag;
        }

        // Fetch open issues with conditional request
        let openItems: GitHubIssue[] = [];
        let newEtag: string | null = null;
        
        try {
            const response = await octokit.issues.listForRepo({
                owner,
                repo,
                state: "open",
                per_page: 100,
                headers,
            });
            
            // Get ETag from response headers
            newEtag = response.headers.etag || null;
            
            // If we got data, paginate for the rest
            openItems = response.data as GitHubIssue[];
            
            // Paginate if there are more items
            if (response.data.length === 100) {
                const remainingItems = await octokit.paginate(octokit.issues.listForRepo, {
                    owner,
                    repo,
                    state: "open",
                    per_page: 100,
                    page: 2,  // Start from page 2
                });
                openItems = [...openItems, ...(remainingItems as GitHubIssue[])];
            }
        } catch (error) {
            // Check for 304 Not Modified
            if (errorStatus(error) === 304) {
                console.log(`[Sync] ${repoName}: No changes (304 Not Modified)`);
                // Update last synced timestamp even for 304
                await db.update(repositories)
                    .set({ lastSyncedAt: new Date().toISOString() })
                    .where(eq(repositories.id, repoId));
                return { repoId, repoName, success: true, created: 0, updated: 0, deleted: 0, skipped: true };
            }
            throw error;
        }

        // Update stored ETag if we got a new one
        if (newEtag) {
            await updateRepositoryEtag(repoId, newEtag);
        }

        // Get current issues in DB for this repo
        const rawDbIssues = await getIssuesByRepoId(repoId);
        // Deduplicate DB issues by number (same PR may have been inserted multiple times)
        const dbIssuesByNumber = new Map<number, typeof rawDbIssues[0]>();
        const duplicateIds: string[] = [];
        for (const i of rawDbIssues) {
            if (dbIssuesByNumber.has(i.number)) {
                duplicateIds.push(i.id); // mark as duplicate for cleanup
            } else {
                dbIssuesByNumber.set(i.number, i);
            }
        }
        // Clean up existing duplicates in DB
        for (const id of duplicateIds) {
            await db.delete(issues).where(eq(issues.id, id));
        }
        const dbIssues = Array.from(dbIssuesByNumber.values());

        // Track GitHub issue numbers we've seen from the open list
        const openNumbers = new Set<number>();

        let created = 0;
        let updated = 0;
        let deleted = 0;

        // For Contributors: filter to only their authored items (PRs and issues)
        const shouldIncludeItem = (item: GitHubIssue): boolean => {
            if (options.role === 'CONTRIBUTOR' && options.username) {
                // Contributors see their own authored PRs and issues
                return item.user.login === options.username;
            }
            // Maintainers see everything
            return true;
        };

        // Process open items
        for (const ghItem of openItems) {
            openNumbers.add(ghItem.number);

            // Skip items that don't match role filter
            if (!shouldIncludeItem(ghItem)) {
                continue;
            }
            
            const isPR = !!ghItem.pull_request;
            const existingIssue = dbIssuesByNumber.get(ghItem.number);

            if (existingIssue) {
                // GitHub bumps updated_at on any change (body, labels, comments, ...).
                const ghUpdatedAt = (ghItem as { updated_at?: string }).updated_at ?? null;
                if (existingIssue.updatedAt !== ghUpdatedAt ||
                    existingIssue.state !== ghItem.state ||
                    existingIssue.title !== ghItem.title ||
                    existingIssue.authorAssociation !== ghItem.author_association) {
                    await db.update(issues)
                        .set({
                            state: ghItem.state,
                            title: ghItem.title,
                            body: ghItem.body || null,
                            authorAssociation: ghItem.author_association,
                            updatedAt: ghUpdatedAt,
                        })
                        .where(eq(issues.id, existingIssue.id));
                    updated++;

                }
            } else {
                // Create new issue
                const newId = uuidv4();
                await db.insert(issues).values({
                    id: newId,
                    githubIssueId: ghItem.id,
                    number: ghItem.number,
                    title: ghItem.title,
                    body: ghItem.body || null,
                    authorName: ghItem.user.login,
                    repoId,
                    repoName,
                    owner,
                    repo,
                    htmlUrl: ghItem.html_url,
                    state: ghItem.state,
                    isPR,
                    authorAssociation: ghItem.author_association,
                    updatedAt: (ghItem as { updated_at?: string }).updated_at ?? null,
                    // Use GitHub's creation time so item age is real, not first-sync time.
                    createdAt: (ghItem as { created_at?: string }).created_at ?? new Date().toISOString(),
                }).onConflictDoNothing();
                created++;

                // Auto-triage new items with the no-AI heuristic so the inbox is classified
                // immediately; maintainers can re-triage (optionally with AI) later.
                try {
                    const t = heuristicTriage({
                        title: ghItem.title,
                        body: ghItem.body,
                        labels: ((ghItem as { labels?: Array<string | { name?: string }> }).labels ?? [])
                            .map((l) => (typeof l === "string" ? l : l.name ?? ""))
                            .filter(Boolean),
                    });
                    await db.insert(triageData).values({
                        id: uuidv4(), issueId: newId, classification: t.classification, summary: t.summary,
                        suggestedLabel: t.suggestedLabel, sentiment: "NEUTRAL", analyzedAt: new Date().toISOString(),
                    });
                } catch (triageErr) {
                    console.warn(`[Sync] ${repoName}#${ghItem.number}: auto-triage skipped`, triageErr);
                }

            }
        }

        // =========================================================================
        // STATE RECONCILIATION: Delete issues/PRs that are closed on GitHub
        // If an issue is in our DB but NOT in GitHub's open list, delete it
        // =========================================================================
        for (const dbIssue of dbIssues) {
            // If issue is in DB but NOT in GitHub's open list, it's closed - delete it
            if (!openNumbers.has(dbIssue.number)) {
                await db.delete(issues)
                    .where(eq(issues.id, dbIssue.id));
                deleted++;

                
                console.log(`[Sync] ${repoName}: Deleted #${dbIssue.number} (closed on GitHub)`);
            }
        }

        // NOTE: sync must never change a user's workspace. (It used to rewrite
        // repo members to a "MENTOR" role, which broke their workspace.)

        return { repoId, repoName, success: true, created, updated, deleted, skipped: false };
    } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        console.error(`Sync error for ${repoName}:`, errorMessage);
        return { repoId, repoName, success: false, created: 0, updated: 0, deleted: 0, skipped: false, error: errorMessage };
    }
}

// =============================================================================
// Sync Single Repository
// =============================================================================

export async function syncSingleRepository(
    accessToken: string,
    repoId: string,
    owner: string,
    repo: string,
    options: SyncOptions = {}
): Promise<SyncResult> {
    const octokit = new Octokit({ auth: accessToken });
    return syncRepository(octokit, repoId, owner, repo, options);
}
