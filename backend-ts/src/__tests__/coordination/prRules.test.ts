/** Maintainer PR rules: what counts as evidence, who is skipped, and what the author is asked. */
import {
    DEFAULT_PR_RULES, PR_RULES_MARKER, bodyEvidence, missingRules, prEvidence, ruleCheck, rulesReply, sanitizePrRules, type PrRules,
} from '@/lib/coordination';
import { comment, pr } from './fixtures';

const ALL: PrRules = { description: true, linkedIssue: true, testing: true, aiNote: true, newcomerLimit: 2, repos: ['o/r'] };
const outsider = { login: 'dev', association: 'NONE' };

describe('bodyEvidence', () => {
    it('an unfilled template is not evidence', () => {
        const e = bodyEvidence('## What changed\n<!-- tested with Copilot, fixes #1 -->\n## How was this tested\n\n**How did you test it?**\n- [ ] I ran the tests\n- [ ] AI helped write this\nTests:\n');
        expect(e).toEqual({ description: false, closes: false, testing: false, aiNote: false });
    });
    it('an unclosed comment hides the rest, as GitHub renders it', () => {
        expect(bodyEvidence('<!-- tested with AI help, fixes #3').closes).toBe(false);
    });
    it('answers under template headings count', () => {
        const e = bodyEvidence('#### Evidence\nNew case in parser.spec.ts\n\n#### AI use\nNone');
        expect(e.testing).toBe(true);
        expect(e.aiNote).toBe(true);
    });
    it.each(['## Testing\nNone', '## Testing\nN/A', 'Not tested yet', "I haven't tested this", '## Tests\nnot tested'])('no test evidence: %s', (b) => {
        expect(bodyEvidence(b).testing).toBe(false);
    });
    it.each(['Tested on macOS', '- [x] Added a unit test', "Doesn't crash when tested on Linux", 'Not tested on Windows, tested on Linux'])('test evidence: %s', (b) => {
        expect(bodyEvidence(b).testing).toBe(true);
    });
    it.each(['Written with help from Copilot', 'No AI', 'AI disclosure: none', "I didn't use any AI tools", 'Written by hand', '- [x] AI helped write this'])('AI note: %s', (b) => {
        expect(bodyEvidence(b).aiNote).toBe(true);
    });
    it('issue links: keyword plus number or URL, not a bare mention', () => {
        expect(bodyEvidence('Fixes #12').closes).toBe(true);
        expect(bodyEvidence('Resolves: acme/api#4').closes).toBe(true);
        expect(bodyEvidence('closes https://github.com/acme/api/issues/4').closes).toBe(true);
        expect(bodyEvidence('See #12').closes).toBe(false);
    });
});

describe('missingRules', () => {
    const thin = pr({ author: outsider, body: 'update', closingIssues: [] });
    it('lists only rules that are on', () => {
        const e = prEvidence(thin, [thin]);
        expect(missingRules(e, ALL)).toEqual(['description', 'linkedIssue', 'testing', 'aiNote']);
        expect(missingRules(e, { ...DEFAULT_PR_RULES, linkedIssue: true })).toEqual(['linkedIssue']);
        expect(missingRules(e, DEFAULT_PR_RULES)).toEqual([]);
    });
    it('skips drafts, bots and the team', () => {
        for (const over of [{ isDraft: true }, { author: { login: 'renovate[bot]', association: 'NONE' } }, { author: { login: 'x', association: 'NONE', isBot: true } },
            { author: { login: 'x', association: 'MEMBER' } }, { author: { login: 'x', association: 'OWNER' } }, { author: { login: 'x', association: 'COLLABORATOR' } }]) {
            const p = pr({ body: '', closingIssues: [], ...over });
            expect(missingRules(prEvidence(p, [p]), ALL)).toEqual([]);
        }
    });
    it('the newcomer limit flags only the PRs over it, and only for newcomers', () => {
        const rules = { ...DEFAULT_PR_RULES, newcomerLimit: 2 };
        const mk = (association: string) => [11, 12, 13].map((number) => pr({ number, author: { login: 'dev', association } }));
        const flagged = (list: ReturnType<typeof mk>) => list.filter((p) => missingRules(prEvidence(p, list), rules).length).map((p) => p.number);
        expect(flagged(mk('FIRST_TIME_CONTRIBUTOR'))).toEqual([13]);
        expect(flagged(mk('CONTRIBUTOR'))).toEqual([]);
    });
    it('remembers a request from the team or the workflow, not from the author', () => {
        const asked = (login: string, association: string) =>
            prEvidence(pr({ comments: [comment(login, `Hi\n\n${PR_RULES_MARKER}`, 2, association)] }), []).askedAt;
        expect(asked('boss', 'OWNER')).toBeTruthy();
        expect(asked('github-actions', 'NONE')).toBeTruthy();
        expect(asked('dev', 'NONE')).toBeNull();
    });
});

describe('reply and check', () => {
    it('asks only for what is missing and never guesses authorship', () => {
        const text = rulesReply(['linkedIssue', 'newcomerLimit'], ALL);
        expect(text).toContain('Fixes #123');
        expect(text).toContain('up to 2 open');
        expect(text).not.toContain('Test evidence');
        expect(rulesReply(['description', 'linkedIssue', 'testing', 'aiNote', 'newcomerLimit'], ALL)).not.toMatch(/generated|looks like|slop|low[- ]effort|detected/i);
    });
    it('covers only the chosen repos, ignoring case', () => {
        const p = pr({ author: outsider, body: '', closingIssues: [] });
        const e = prEvidence(p, [p]);
        expect(ruleCheck('O/R', e, ALL)?.missing.map((m) => m.id)).toContain('testing');
        expect(ruleCheck('o/other', e, ALL)).toBeNull();
        expect(ruleCheck('o/r', undefined, ALL)).toBeNull();
    });
});

describe('sanitizePrRules', () => {
    it('defaults to everything off', () => {
        for (const x of [undefined, null, 'x', [], {}]) expect(sanitizePrRules(x)).toEqual(DEFAULT_PR_RULES);
    });
    it('drops hostile or malformed values', () => {
        const r = sanitizePrRules({ description: 'yes', testing: true, newcomerLimit: 999, repos: ['a/b', 'A/B', 'a/b/c', '../x/y', 'a/${{ secrets.X }}', 5], extra: 1 });
        expect(r).toEqual({ ...DEFAULT_PR_RULES, testing: true, newcomerLimit: 10, repos: ['a/b'] });
        expect(sanitizePrRules({ newcomerLimit: '3); evil(' }).newcomerLimit).toBeNull();
        expect(sanitizePrRules({ newcomerLimit: -1 }).newcomerLimit).toBeNull();
    });
});
