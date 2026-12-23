import { areasOf, buildLearning, cleanNote, isPraise, themeOf, trendOf, type LearningNote, type LearningPr } from '@/lib/learning/rules';

const day = (n: number) => new Date(Date.UTC(2026, 0, n)).toISOString();
const pr = (n: number, over: Partial<LearningPr> = {}): LearningPr => ({
    repo: 'o/r', number: n, title: `PR ${n}`, url: `https://github.com/o/r/pull/${n}`, state: 'merged',
    createdAt: day(n), endedAt: day(n), files: ['src/lib/a.ts'], fileCount: 1, feedback: [], peopleReviewed: true, ...over,
});
const ask = (id: string, body: string, bot = false) => ({ id, author: bot ? 'copilot' : 'rev', bot, body, path: null, url: 'https://github.com/x', at: day(1) });
const note = (n: number, over: Partial<LearningNote> = {}): LearningNote => ({ repo: 'o/r', number: n, learned: '', different: '', themes: {}, updatedAt: 1, ...over });

describe('areasOf', () => {
    it('groups by two folder levels, most files first, with tests and docs apart', () => {
        expect(areasOf(['src/lib/a.ts', 'src/lib/deep/b.ts', 'src/ui/c.tsx', 'src/lib/a.test.ts', 'README.md', 'package.json']))
            .toEqual([{ name: 'src/lib', files: 2 }, { name: 'docs', files: 1 }, { name: 'project root', files: 1 }, { name: 'src/ui', files: 1 }, { name: 'tests', files: 1 }]);
    });
    it('skips lockfiles and vendored files', () => {
        expect(areasOf(['package-lock.json', 'dist/app.js', 'api/Cargo.lock'])).toEqual([]);
    });
});

describe('themeOf', () => {
    it('ignores code blocks and quoted text', () => {
        expect(themeOf('```ts\nadd tests\n```\n> please add tests\nHmm.')).toBe('unsorted');
    });
    it('leaves unclear comments unsorted', () => {
        expect(themeOf('Not sure about this one.')).toBe('unsorted');
    });
});

describe('isPraise', () => {
    it('drops thanks but keeps praise that carries a request', () => {
        expect(isPraise('Nice tests!')).toBe(true);
        expect(isPraise('Nice, but please add tests')).toBe(false);
        expect(isPraise('Add tests')).toBe(false);
    });
});

describe('buildLearning', () => {
    it('keeps merged or reviewed pull requests, newest first', () => {
        const got = buildLearning([pr(1), pr(2, { state: 'closed', peopleReviewed: false }), pr(3, { state: 'open' }),
            pr(4, { state: 'closed', peopleReviewed: false, feedback: [ask('b', 'Add tests', true)] })], []);
        expect(got.prs.map((p) => p.number)).toEqual([4, 3, 1]);
    });
    it('marks an area new only when an older pull request in the same repo is loaded', () => {
        const got = buildLearning([pr(1), pr(2, { files: ['src/lib/b.ts', 'api/x.ts'] }), pr(3, { repo: 'o/other', files: ['api/x.ts'] })], []);
        const byNumber = Object.fromEntries(got.prs.map((p) => [p.number, p.areas.filter((a) => a.isNew).map((a) => a.name)]));
        expect(byNumber).toEqual({ 1: [], 2: ['api'], 3: [] });
    });
    it('keeps bot comments apart and out of the trend', () => {
        const prs = [1, 2, 3, 4, 5, 6].map((n) => pr(n, { feedback: [ask(`b${n}`, 'Please add tests', true)] }));
        const got = buildLearning(prs, []);
        expect(got.trend.themes).toEqual([]);
        expect(got.prs[0].asked).toEqual([]);
        expect(got.prs[0].fromBots).toHaveLength(1);
    });
    it('uses your correction instead of the word rules, and matches repos in any case', () => {
        const got = buildLearning([pr(1, { repo: 'O/R', feedback: [ask('a', 'Please add tests')] })], [note(1, { learned: 'x', themes: { a: 'scope' } })]);
        expect(got.prs[0].asked[0]).toMatchObject({ theme: 'scope', corrected: true });
        expect(got.prs[0].note).toMatchObject({ learned: 'x' });
    });
    it('a correction changes the trend', () => {
        const prs = [1, 2, 3, 4, 5, 6].map((n) => pr(n, { feedback: n < 4 ? [ask(`a${n}`, 'Please add tests')] : [] }));
        expect(buildLearning(prs, []).trend.themes).toMatchObject([{ theme: 'tests', earlier: 3, later: 0, verdict: 'less' }]);
        const fixed = [1, 2, 3].map((n) => note(n, { themes: { [`a${n}`]: 'unsorted' } }));
        expect(buildLearning(prs, fixed).trend.themes).toEqual([]);
    });
});

describe('trendOf', () => {
    const run = (sets: string[][]) => trendOf(sets.map((themes, i) => ({ at: day(i + 1), themes: themes as never })));
    it('needs three reviewed pull requests on each side', () => {
        const got = run([['tests'], ['tests'], [], [], []]);
        expect(got).toMatchObject({ ready: false, reviewed: 5, needed: 6 });
        expect(got.themes).toMatchObject([{ theme: 'tests', verdict: 'not_enough' }]);
    });
    it('sorts by date before splitting', () => {
        const items = [{ at: day(9), themes: [] }, { at: day(8), themes: [] }, { at: day(7), themes: [] },
            { at: day(1), themes: ['tests' as const] }, { at: day(2), themes: ['tests' as const] }, { at: day(3), themes: [] }];
        expect(trendOf(items).themes[0]).toMatchObject({ earlier: 2, later: 0, verdict: 'less' });
    });
    it('does not call one mention a change', () => {
        expect(run([['tests'], [], [], [], [], []]).themes[0].verdict).toBe('not_enough');
    });
});

describe('cleanNote', () => {
    const ok = { repo: 'O/R', number: 3, learned: '  a  ', different: '', themes: {} };
    it('trims text and lower-cases the repo', () => {
        expect(cleanNote(ok)).toEqual({ ok: true, value: { repo: 'o/r', number: 3, learned: 'a', different: '', themes: {} } });
    });
    it('rejects text that is too long instead of cutting it', () => {
        expect(cleanNote({ ...ok, learned: 'x'.repeat(2001) })).toMatchObject({ ok: false });
    });
    it('rejects bad repos, numbers and themes', () => {
        expect(cleanNote({ ...ok, repo: 'nope' }).ok).toBe(false);
        expect(cleanNote({ ...ok, number: 0 }).ok).toBe(false);
        expect(cleanNote({ ...ok, themes: { a: 'magic' } }).ok).toBe(false);
        expect(cleanNote({ ...ok, themes: { __proto__x: 'tests' } }).ok).toBe(true);
    });
});
