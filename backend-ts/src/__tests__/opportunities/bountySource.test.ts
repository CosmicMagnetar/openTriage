import { bountyRepoQueries, type BountyIssue, type RepoFacts } from '@/lib/opportunities/adapters/bounties';
import { fetchBounties } from '@/lib/opportunities/bountySource';

const today = '2026-12-24';
const issue = (repo: string): BountyIssue => ({
    html_url: `https://github.com/${repo}/issues/1`, title: 'Fix it', repository_url: `https://api.github.com/repos/${repo}`,
    labels: [{ name: 'bounty' }], created_at: '2026-12-01T00:00:00Z',
});
const facts = (full_name: string, over: Partial<RepoFacts> = {}): RepoFacts => ({
    full_name, private: false, archived: false, stargazers_count: 500, created_at: '2024-01-01T00:00:00Z', license: { spdx_id: 'MIT' }, ...over,
});

/** A pretend GitHub that records each request. */
function github(repos: RepoFacts[], over: { incomplete?: boolean; pulls?: (repo: string) => unknown } = {}) {
    const calls: string[] = [];
    const get = async (url: string) => {
        calls.push(url);
        if (url.includes('/search/issues')) return { items: repos.map((r) => issue(r.full_name)) };
        if (url.includes('/search/repositories')) {
            const q = new URL(url).searchParams.get('q')!.split(' ');
            return { items: repos.filter((r) => q.includes(`repo:${r.full_name}`)), incomplete_results: !!over.incomplete };
        }
        const repo = url.split('/repos/')[1].split('/pulls')[0];
        return over.pulls ? over.pulls(repo) : [{ merged_at: '2026-12-20T00:00:00Z' }];
    };
    return { get, core: () => calls.filter((u) => !u.includes('/search/')), search: () => calls.filter((u) => u.includes('/search/')) };
}

describe('fetchBounties', () => {
    it('reads pull requests only for repos that pass the first check', async () => {
        const gh = github([
            facts('good/repo'),
            facts('no/licence', { license: null }),
            facts('odd/licence', { license: { spdx_id: 'NOASSERTION' } }),
            facts('few/stars', { stargazers_count: 19 }),
            facts('old/archived', { archived: true }),
            facts('brand/new', { created_at: '2026-12-01T00:00:00Z' }),
        ]);
        const list = await fetchBounties(gh.get, today);
        expect(list.map((p) => p.repo)).toEqual(['good/repo']);
        expect(gh.core()).toHaveLength(1);
    });

    it('looks up many repos per search, each exactly once', async () => {
        const repos = Array.from({ length: 95 }, (_, i) => facts(`org/r${i}`, { stargazers_count: 1 }));
        const gh = github(repos);
        await fetchBounties(gh.get, today);
        expect(gh.core()).toHaveLength(0);
        expect(gh.search()).toHaveLength(3 + 3); // three label searches, then 95 repos in groups of 40
        const asked = bountyRepoQueries(repos.map((r) => issue(r.full_name))).join(' ').match(/repo:\S+/g)!;
        expect(new Set(asked).size).toBe(95);
        expect(asked).toHaveLength(95);
    });

    it('fails on a rate limit or a partial answer, so the previous rows are kept', async () => {
        const limited = github([facts('good/repo')], { pulls: () => { throw new Error('403 https://api.github.com/x'); } });
        await expect(fetchBounties(limited.get, today)).rejects.toThrow('403');
        await expect(fetchBounties(github([facts('good/repo')], { incomplete: true }).get, today)).rejects.toThrow('incomplete');
    });

    it('skips one unreadable repo and keeps the rest', async () => {
        const gh = github([facts('gone/repo'), facts('good/repo')], {
            pulls: (r) => { if (r === 'gone/repo') throw new Error('404 https://api.github.com/x'); return [{ merged_at: '2026-12-20T00:00:00Z' }]; },
        });
        expect((await fetchBounties(gh.get, today)).map((p) => p.repo)).toEqual(['good/repo']);
    });
});
