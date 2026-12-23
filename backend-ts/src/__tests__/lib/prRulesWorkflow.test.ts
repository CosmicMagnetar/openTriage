/**
 * The generated workflow: safe by construction, and the same verdict and words
 * as the queue. The script is run here against a fake GitHub client.
 */
import { DEFAULT_PR_RULES, PR_RULES_MARKER, TEXT, missingRules, prEvidence, rulesReply, type PRItem, type PrRules } from '@/lib/coordination';
import { NEEDS_DETAILS_LABEL, WORKFLOW_PATH, githubEditorUrl, rulesWorkflow, workflowStatus } from '@/lib/maintainer/prRulesWorkflow';
import { pr } from '../coordination/fixtures';

const yaml = jest.requireActual<{ load: (text: string) => unknown }>('js-yaml');

const ALL: PrRules = { description: true, linkedIssue: true, testing: true, aiNote: true, newcomerLimit: 2, repos: ['o/r'] };
type Step = { uses?: string; run?: string; with?: { script: string } };
type Doc = { on: Record<string, { types: string[] }>; permissions: Record<string, string>; jobs: { rules: { permissions?: unknown; steps: Step[] } } };
const parse = (rules: PrRules) => yaml.load(rulesWorkflow(rules)) as Doc;

interface Comment { id: number; body: string; user: { login: string }; author_association: string }

async function run(item: PRItem, open: PRItem[], rules = ALL, comments: Comment[] = []) {
    const calls: Array<[string, Record<string, unknown>]> = [];
    const log = (name: string) => async (args: Record<string, unknown>) => { calls.push([name, args]); };
    const list = { pulls: () => undefined, comments: () => undefined };
    const github = {
        graphql: async () => ({ repository: { pullRequest: {
            body: item.body, isDraft: item.isDraft, state: item.state, authorAssociation: item.author.association,
            author: { login: item.author.login, __typename: item.author.isBot ? 'Bot' : 'User' },
            closingIssuesReferences: { totalCount: item.closingIssues.length }, labels: { nodes: item.labels.map((name) => ({ name })) },
        } } }),
        paginate: async (fn: unknown) => (fn === list.pulls ? open.map((p) => ({ number: p.number, user: { login: p.author.login } })) : comments),
        rest: {
            pulls: { list: list.pulls },
            issues: { listComments: list.comments, createComment: log('create'), updateComment: log('update'), addLabels: log('label'), removeLabel: log('unlabel') },
        },
    };
    const context = { repo: { owner: 'o', repo: 'r' }, payload: { pull_request: { number: item.number } } };
    const script = parse(rules).jobs.rules.steps[0].with!.script;
    const AsyncFunction = Object.getPrototypeOf(async () => undefined).constructor;
    await new AsyncFunction('github', 'context', 'core', script)(github, context, { info: () => undefined });
    return calls;
}

const dev = { login: 'dev', association: 'NONE' };
const bodies = [
    '', 'update', 'Fixes #12', 'Fixes the crash on start by checking for null before reading the config.\n\nTested locally. Written with help from Copilot. Closes #4',
    '## What\n<!-- hint -->\n## Testing\n- [ ] ran tests\n## AI use\n', '#### Evidence\nNew case in parser.spec.ts\n#### AI use\nNone',
    "I haven't tested this\r\nAI: none", 'Not tested yet', "Doesn't crash when tested", 'Tests:\nHow was it tested?\nBy hand', '`${{ github.token }}` and "quotes" \\ \u2019 done',
];

describe('same verdict as the queue', () => {
    it.each(bodies)('body: %j', async (body) => {
        for (const closingIssues of [[], [1]]) {
            for (const over of [{}, { isDraft: true }, { author: { login: 'm', association: 'MEMBER' } }, { author: { login: 'x-bot', association: 'NONE' } }, { author: { login: 'app', association: 'NONE', isBot: true } }, { author: { login: 'dev', association: 'CONTRIBUTOR' } }]) {
                const item = pr({ number: 30, author: dev, body, closingIssues, ...over });
                const open = [item, ...[7, 8].map((number) => pr({ number, author: { ...item.author, login: item.author.login.toUpperCase() } }))];
                const missing = missingRules(prEvidence(item, open), ALL);
                const calls = await run(item, open);
                if (missing.length === 0) expect(calls).toEqual([]);
                else {
                    expect(calls.map((c) => c[0])).toEqual(['create', 'label']);
                    expect(calls[0][1].body).toBe(`${rulesReply(missing, ALL)}\n\n${PR_RULES_MARKER}`);
                }
            }
        }
    });
});

describe('one comment, kept up to date', () => {
    const rules = { ...DEFAULT_PR_RULES, linkedIssue: true };
    const thin = pr({ author: dev, body: 'x', closingIssues: [] });
    const said = `${rulesReply(['linkedIssue'], rules)}\n\n${PR_RULES_MARKER}`;
    const bot = (body: string) => ({ id: 9, body, user: { login: 'github-actions[bot]' }, author_association: 'NONE' });

    it('does nothing when it already said so', async () => {
        expect(await run({ ...thin, labels: [NEEDS_DETAILS_LABEL] }, [thin], rules, [bot(said)])).toEqual([]);
    });
    it('edits its comment and clears the label once fixed', async () => {
        const calls = await run({ ...thin, body: 'Fixes #1', labels: [NEEDS_DETAILS_LABEL] }, [thin], rules, [bot(said)]);
        expect(calls.map((c) => c[0])).toEqual(['update', 'unlabel']);
        expect(calls[0][1]).toMatchObject({ comment_id: 9, body: `${TEXT.done}\n\n${PR_RULES_MARKER}` });
    });
    it('only labels when a maintainer already asked; an author cannot fake that', async () => {
        const by = (author_association: string) => ({ id: 3, body: PR_RULES_MARKER, user: { login: 'z' }, author_association });
        expect((await run(thin, [thin], rules, [by('OWNER')])).map((c) => c[0])).toEqual(['label']);
        expect((await run(thin, [thin], rules, [by('NONE')])).map((c) => c[0])).toEqual(['create', 'label']);
    });
});

describe('safety', () => {
    const text = rulesWorkflow(ALL);
    const doc = parse(ALL);
    it('one pinned step: no checkout, no shell, least permissions', () => {
        expect(Object.keys(doc.on)).toEqual(['pull_request_target']);
        expect(doc.permissions).toEqual({ 'pull-requests': 'write', issues: 'read' });
        expect(doc.jobs.rules.permissions).toBeUndefined();
        expect(doc.jobs.rules.steps).toHaveLength(1);
        expect(doc.jobs.rules.steps[0].uses).toMatch(/^actions\/github-script@[0-9a-f]{40}$/);
        expect(doc.jobs.rules.steps[0].run).toBeUndefined();
    });
    it('the script holds no ${{ }}, never closes, merges or runs anything', () => {
        const script = doc.jobs.rules.steps[0].with!.script;
        expect(script).not.toContain('${{');
        expect(script).not.toMatch(/require\(|import\(|exec|eval|fetch\(|pulls\.(update|merge)|issues\.update\(/);
        expect(text.match(/\$\{\{.*?\}\}/g)).toEqual(['${{ github.event.pull_request.number }}']);
    });
});

describe('status and link', () => {
    it('knows absent, current and outdated', () => {
        const y = rulesWorkflow(ALL);
        expect(workflowStatus(null, y)).toBe('absent');
        expect(workflowStatus(y.replace(/\n/g, '\r\n'), y)).toBe('current');
        expect(workflowStatus(y, rulesWorkflow({ ...ALL, testing: false }))).toBe('outdated');
    });
    it("opens GitHub's editor on the default branch", () => {
        expect(githubEditorUrl('o/r', 'main', 'outdated')).toBe(`https://github.com/o/r/edit/main/${WORKFLOW_PATH}`);
        expect(githubEditorUrl('o/r', 'rel/1#x', 'absent')).toBe('https://github.com/o/r/new/rel/1%23x?filename=.github%2Fworkflows%2Fopentriage-pr-rules.yml');
    });
});
