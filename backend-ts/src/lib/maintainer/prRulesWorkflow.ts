/**
 * Turns a maintainer's PR rules into a GitHub Actions workflow they review and
 * commit themselves. Pure. OpenTriage never commits it: our sign-in lacks the
 * `workflow` scope, and enforcing rules is the maintainer's decision.
 *
 * Safety: `pull_request_target` has write access even for forks, so this must
 * NEVER check out, install or run anything from the pull request, and never put
 * pull request text inside `${{ }}`. The script only reads fields through the API.
 */
import { MIN_DESCRIPTION, PATTERNS, PR_RULES_MARKER, TEXT, type PrRules } from "@/lib/coordination/prRules";

export const WORKFLOW_PATH = ".github/workflows/opentriage-pr-rules.yml";
export const NEEDS_DETAILS_LABEL = "needs-details";
/** actions/github-script v9.0.0, pinned so a moved tag can't change what runs. */
const GITHUB_SCRIPT = "actions/github-script@3a2844b7e9c422d3c10d287c895573f7108da1b3 # v9.0.0";

const regex = (r: RegExp) => `new RegExp(${JSON.stringify(r.source)}, ${JSON.stringify(r.flags)})`;

/** The script inside the workflow. Mirrors `bodyEvidence` and `missingRules`. */
export function workflowScript(rules: PrRules): string {
    const { description, linkedIssue, testing, aiNote, newcomerLimit } = rules;
    return `// The rules. Change them here, or in OpenTriage and copy the new file.
const RULES = ${JSON.stringify({ description, linkedIssue, testing, aiNote, newcomerLimit })};
const LABEL = ${JSON.stringify(NEEDS_DETAILS_LABEL)};
const MARKER = ${JSON.stringify(PR_RULES_MARKER)};
const TEXT = ${JSON.stringify(TEXT, null, 2)};
const RE = {
${Object.entries(PATTERNS).map(([k, r]) => `  ${k}: ${regex(r)},`).join("\n")}
};
const TEAM = ["OWNER", "MEMBER", "COLLABORATOR"];
const NEWCOMER = ["FIRST_TIME_CONTRIBUTOR", "FIRST_TIMER", "NONE"];

const { owner, repo } = context.repo;
const number = context.payload.pull_request.number;
const { repository } = await github.graphql(
  \`query($owner: String!, $repo: String!, $number: Int!) {
    repository(owner: $owner, name: $repo) { pullRequest(number: $number) {
      body isDraft state authorAssociation author { login __typename }
      closingIssuesReferences { totalCount } labels(first: 100) { nodes { name } }
    } }
  }\`, { owner, repo, number });
const pr = repository.pullRequest;
const login = pr.author ? pr.author.login : "ghost";
const isBot = (pr.author && pr.author.__typename === "Bot") || /\\[bot\\]$|-bot$|^dependabot|^renovate/i.test(login);
if (pr.state !== "OPEN" || pr.isDraft || isBot || TEAM.includes(pr.authorAssociation)) {
  core.info("Rules do not apply to this pull request.");
  return;
}

// The author's own words: template headings, hints and unticked boxes don't count.
const own = [];
let heading = "", testing = false, aiNote = false;
for (const line of (pr.body || "").replace(RE.comment, "").split(/\\r?\\n/)) {
  if (RE.heading.test(line)) { heading = line; continue; }
  if (!line.trim() || RE.leftover.test(line)) continue;
  own.push(line.trim());
  if (RE.aiHeading.test(heading)) aiNote = true;
  if (RE.testHeading.test(heading) && !RE.nothing.test(line) && !/^\\W*$/.test(line.replace(RE.notTested, ""))) testing = true;
}
const text = own.join("\\n");

const missing = [];
if (RULES.description && text.length < ${MIN_DESCRIPTION}) missing.push("description");
if (RULES.linkedIssue && !pr.closingIssuesReferences.totalCount && !RE.closes.test(text)) missing.push("linkedIssue");
if (RULES.testing && !testing && !RE.tested.test(text.replace(RE.notTested, ""))) missing.push("testing");
if (RULES.aiNote && !aiNote && !RE.aiNote.test(text) && !RE.aiShort.test(text)) missing.push("aiNote");
if (RULES.newcomerLimit !== null && NEWCOMER.includes(pr.authorAssociation)) {
  const open = await github.paginate(github.rest.pulls.list, { owner, repo, state: "open", per_page: 100 });
  const older = open.filter((p) => p.number < number && p.user && p.user.login.toLowerCase() === login.toLowerCase());
  if (older.length >= RULES.newcomerLimit) missing.push("newcomerLimit");
}
core.info(missing.length ? "Missing: " + missing.join(", ") : "Nothing missing.");

const comments = await github.paginate(github.rest.issues.listComments, { owner, repo, issue_number: number, per_page: 100 });
const marked = comments.filter((c) => (c.body || "").includes(MARKER));
const mine = marked.find((c) => c.user && c.user.login === "github-actions[bot]");
const askedByTeam = marked.some((c) => TEAM.includes(c.author_association));
const say = async (message) => {
  const body = message + "\\n\\n" + MARKER;
  if (!mine) await github.rest.issues.createComment({ owner, repo, issue_number: number, body });
  else if (mine.body !== body) await github.rest.issues.updateComment({ owner, repo, comment_id: mine.id, body });
};
const labelled = pr.labels.nodes.some((l) => l.name === LABEL);

if (missing.length === 0) {
  if (mine) await say(TEXT.done);
  if (labelled) await github.rest.issues.removeLabel({ owner, repo, issue_number: number, name: LABEL });
  return;
}
const items = missing.map((id) => "- " + TEXT.items[id].replace("{limit}", String(RULES.newcomerLimit)));
const outro = missing.some((id) => id !== "newcomerLimit") ? "\\n\\n" + TEXT.outro : "";
// A maintainer who already asked from OpenTriage doesn't need a second comment.
if (mine || !askedByTeam) await say(TEXT.intro + "\\n\\n" + items.join("\\n") + outro);
if (!labelled) await github.rest.issues.addLabels({ owner, repo, issue_number: number, labels: [LABEL] });`;
}

export function rulesWorkflow(rules: PrRules): string {
    const script = workflowScript(rules).split("\n").map((l) => (l ? `            ${l}` : "")).join("\n");
    return `# Pull request rules, generated by OpenTriage. Review it before you commit it.
# Asks for missing details with one comment and the "${NEEDS_DETAILS_LABEL}" label. Never closes anything.
#
# pull_request_target can write to pull requests from forks. That is safe here
# because nothing from the pull request is checked out or run. Keep it that way:
# do not add a checkout, install or build step to this file.
name: Pull request rules
on:
  pull_request_target:
    types: [opened, edited, reopened, ready_for_review]
permissions:
  pull-requests: write
  issues: read
concurrency:
  group: opentriage-pr-rules-\${{ github.event.pull_request.number }}
jobs:
  rules:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - uses: ${GITHUB_SCRIPT}
        with:
          script: |
${script}
`;
}

export type WorkflowStatus = "absent" | "current" | "outdated";

export function workflowStatus(existing: string | null, wanted: string): WorkflowStatus {
    if (existing === null) return "absent";
    return existing.replace(/\r\n/g, "\n").trim() === wanted.trim() ? "current" : "outdated";
}

/**
 * GitHub's own editor: a new, named file or the existing one. The maintainer
 * pastes the copied file; it is about 14 KB when encoded, too long for a link.
 */
export function githubEditorUrl(repo: string, branch: string, status: WorkflowStatus): string {
    const ref = branch.split("/").map(encodeURIComponent).join("/");
    return status === "absent"
        ? `https://github.com/${repo}/new/${ref}?filename=${encodeURIComponent(WORKFLOW_PATH)}`
        : `https://github.com/${repo}/edit/${ref}/${WORKFLOW_PATH}`;
}
