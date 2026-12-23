import { gsocFromApi } from '@/lib/opportunities/adapters/gsoc';
import { outreachyFromHtml } from '@/lib/opportunities/adapters/outreachy';
import { bountiesToPrograms, bountyRepoProblem, type BountyRepo } from '@/lib/opportunities/adapters/bounties';
import { parseHumanDate, addYears } from '@/lib/opportunities/dates';

const ms = (name: string, d: string) => ({ name, datetime: `${d}T18:00:00Z`, label: name });
const gsoc2026 = {
    name: '2026', slug: '2026', milestones: [
        ms('org_application_start', '2026-01-19'), ms('org_application_deadline', '2026-02-03'),
        ms('contributor_proposals_open', '2026-03-16'), ms('proposal_deadline', '2026-03-31'),
        ms('project_work_start', '2026-05-25'), ms('project_completion', '2026-08-31'), ms('project_completion', '2026-11-09'),
    ],
};

describe('dates', () => {
    it('parses human dates', () => {
        expect(parseHumanDate('Aug. 31, 2026')).toBe('2026-08-31');
        expect(parseHumanDate('March 8, 2027')).toBe('2027-03-08');
        expect(parseHumanDate('Sept 1, 2026')).toBe('2026-09-01');
        expect(parseHumanDate('nonsense')).toBeNull();
    });
    it('adds years safely', () => expect(addYears('2028-02-29', 1)).toBe('2029-02-28'));
});

describe('gsoc', () => {
    it('official dates while the year is live, first milestone wins', () => {
        const p = gsocFromApi([gsoc2026], '2026-03-01')!;
        expect(p.verification).toBe('official');
        expect(p.phases.find((x) => x.name === 'Contributor proposals')).toEqual({ name: 'Contributor proposals', kind: 'application', start: '2026-03-16', end: '2026-03-31' });
        expect(p.phases.find((x) => x.name === 'Coding period')!.end).toBe('2026-08-31');
    });
    it('after the year ends, shows next year as usual timing until Google publishes it', () => {
        const p = gsocFromApi([gsoc2026], '2026-11-20')!;
        expect(p.verification).toBe('estimated');
        expect(p.name).toBe('Google Summer of Code 2027');
        expect(p.phases[1]).toMatchObject({ start: '2027-03-16', end: '2027-03-31' });
        expect(p.phases[1].name).toMatch(/usual timing/);
    });
});

describe('outreachy', () => {
    it('reads round dates from the applicant page text', () => {
        const html = '<p>Initial applications are due on <b>Aug. 31, 2026</b>.</p><p>The internship runs from Dec. 7, 2026 to March 8, 2027.</p>';
        const p = outreachyFromHtml(html)!;
        expect(p.phases).toEqual([
            { name: 'Initial applications', kind: 'application', start: '2026-08-03', end: '2026-08-31' },
            { name: 'Internship', kind: 'work', start: '2026-12-07', end: '2027-03-08' },
        ]);
    });
    it('null when the page changed shape', () => expect(outreachyFromHtml('<p>Coming soon</p>')).toBeNull());
});

describe('bounties', () => {
    const healthy: BountyRepo = { stars: 5000, createdAt: '2024-01-01T00:00:00Z', closedPRs: [{ merged_at: '2026-12-20T10:00:00Z' }, { merged_at: null }] };
    // Each issue gets its own URL, as on GitHub (the adapter dedupes by URL).
    const issue = (repo: string, title: string, labels: string[]) => ({ html_url: `https://github.com/${repo}/issues/${encodeURIComponent(title)}`, title, repository_url: `https://api.github.com/repos/${repo}`, labels: labels.map((name) => ({ name })), created_at: '2026-11-01' });
    it('groups per repo, drops low-star repos, reads amounts', () => {
        const list = bountiesToPrograms([
            issue('good/repo', 'Fix A', ['💎 Bounty', '$250']),
            issue('good/repo', 'Fix B', ['bounty']),
            issue('spam/repo', 'X', ['💎 Bounty']),
        ], new Map([['good/repo', healthy], ['spam/repo', { ...healthy, stars: 3 }]]), '2026-12-23');
        expect(list).toHaveLength(1);
        expect(list[0]).toMatchObject({ kind: 'bounty', name: 'Bounties in good/repo', reward: '$250' });
        expect(list[0].summary).toMatch(/^2 open issues labelled as a bounty/);
        expect(list[0].lastMergedAt).toBe('2026-12-20');
    });
    it('never promises payment when no amount is stated', () => {
        const [p] = bountiesToPrograms([issue('good/repo', 'Fix B', ['bounty'])], new Map([['good/repo', healthy]]), '2026-12-23');
        expect(p.reward).toBeNull();
        expect(p.summary).not.toMatch(/paid on merge/i);
    });
    it('drops bait, abandoned and brand-new repos', () => {
        const at = (r: Partial<BountyRepo>) => bountyRepoProblem({ ...healthy, ...r }, '2026-12-23');
        expect(at({})).toBeNull();
        // UnsafeLabs/Bounty-Hunters on 2026-12-23: 59 stars, 4,641 closed pull requests, none merged.
        expect(at({ stars: 59, createdAt: '2026-05-13T00:00:00Z', closedPRs: Array(100).fill({ merged_at: null }) })).toBe('no recently merged pull requests');
        // getdozer/dozer: 1,574 stars, last merge in April 2024.
        expect(at({ closedPRs: [{ merged_at: '2024-04-16T00:00:00Z' }] })).toBe('nothing merged in 90 days');
        expect(at({ createdAt: '2026-12-17T00:00:00Z' })).toBe('repo is newer than 90 days');
        expect(at({ closedPRs: [{ merged_at: '2026-12-20T00:00:00Z' }, ...Array(99).fill({ merged_at: null })] })).toMatch(/closed unmerged/);
        // Exactly 90 days ago still counts as active.
        expect(at({ closedPRs: [{ merged_at: '2026-09-24T00:00:00Z' }] })).toBeNull();
    });
});


import event from './devpost.json';
import { devpostFromApi } from '@/lib/opportunities/adapters/devpost';

describe('public open-source contests', () => {
    const collect = (changes = {}) => devpostFromApi({ hackathons: [{ ...event, ...changes }] }, '2026-12-20');
    it('keeps source deadlines and ignores zero prizes', () => {
        expect(collect()[0]).toMatchObject({ reward: null, phases: [{ start: '2026-11-29', end: '2026-12-31' }] });
        expect(collect({ submission_period_dates: 'Dec 18 - 24, 2026' })[0].phases[0].end).toBe('2026-12-24');
        expect(collect({ submission_period_dates: 'Dec 18, 2026 - Jan 04, 2027', prize_amount: '$<span data-currency-value>10,000</span>' })[0].reward).toBe('$10,000');
    });
    it.each([{ invite_only: true }, { open_state: 'closed' }, { title: 'Unrelated' },
        { url: 'https://x.devpost.com.example.org/' }, { submission_period_dates: 'Dec 10 - 19, 2026' },
        { submission_period_dates: 'Feb 28 - 30, 2027' }])('excludes %j', changes => expect(collect(changes)).toEqual([]));
});
