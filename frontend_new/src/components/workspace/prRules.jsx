/**
 * PR rules on the Pull requests page: what a maintainer asks of every pull
 * request, the reply for one that misses something, and the workflow file they
 * can commit to have GitHub ask for them. Nothing is posted without a click.
 */
import { useState } from 'react';
import { Check, Copy, ListChecks, Send } from 'lucide-react';
import { toast } from 'sonner';
import { keys, workApi } from '../../services/workApi';
import { invalidate, useQuery } from '../../lib/query';
import { useGoals } from './forYou';
import { Button, Card, ErrorLine, ExtLink, Tag, Textarea, timeAgo } from './ui';

const RULES = [
  ['description', 'Real description', 'description'],
  ['linkedIssue', 'Linked issue', 'linked issue'],
  ['testing', 'Test evidence', 'test evidence'],
  ['aiNote', 'AI-use note', 'AI-use note'],
];
const LIMITS = [1, 2, 3, 5];
const NONE = { description: false, linkedIssue: false, testing: false, aiNote: false, newcomerLimit: null, repos: [] };

export const hasRules = (r) => RULES.some(([id]) => r[id]) || r.newcomerLimit != null;

export function rulesSummary(r) {
  const parts = RULES.filter(([id]) => r[id]).map(([, , short]) => short);
  if (r.newcomerLimit != null) parts.push(`${r.newcomerLimit} open per newcomer`);
  return `${parts.join(', ')} · ${r.repos.length} ${r.repos.length === 1 ? 'repo' : 'repos'}`;
}

function Chip({ on, onClick, children }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on}
      className={`ctl-sm px-2.5 rounded-md fs-12-5 inline-flex items-center gap-1.5 border transition-colors max-w-full ${on ? 'seg-on border-transparent' : 'border-[var(--line)] text-[var(--muted)] hover:text-[var(--text)]'}`}>
      {on && <Check className="w-3 h-3 shrink-0" />}<span className="truncate">{children}</span>
    </button>
  );
}

const field = 'grid gap-1.5 sm:grid-cols-[150px_minmax(0,1fr)] sm:items-start';
const label = 'fs-13 text-[var(--text-2)] pt-1';

function RulesEditor({ initial, onDone, onSaved }) {
  const [r, setR] = useState(initial);
  const [busy, setBusy] = useState(false);
  const tracked = useQuery(keys.repos(), () => workApi.trackedRepos(), { staleMs: 60_000 });
  const repos = tracked.data?.repos ?? [];
  const has = (repo) => r.repos.some((x) => x.toLowerCase() === repo.toLowerCase());
  const toggleRepo = (repo) => setR({ ...r, repos: has(repo) ? r.repos.filter((x) => x.toLowerCase() !== repo.toLowerCase()) : [...r.repos, repo] });
  const allOn = repos.length > 0 && repos.every(has);
  const needsRepo = hasRules(r) && r.repos.length === 0;

  const save = async () => {
    setBusy(true);
    try {
      await workApi.saveGoals({ prRules: r });
      ['goals', 'prs:', 'pr-workflow:'].forEach(invalidate);
      toast.success('Rules saved');
      onSaved();
      onDone();
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-3.5">
      <div className={field}><span className={label}>Every PR needs</span>
        <div className="flex flex-wrap gap-1.5">{RULES.map(([id, name]) => <Chip key={id} on={r[id]} onClick={() => setR({ ...r, [id]: !r[id] })}>{name}</Chip>)}</div>
      </div>
      <div className={field}><span className={label}>Open PRs per newcomer</span>
        <div className="flex flex-wrap gap-1.5">
          <Chip on={r.newcomerLimit == null} onClick={() => setR({ ...r, newcomerLimit: null })}>No limit</Chip>
          {LIMITS.map((n) => <Chip key={n} on={r.newcomerLimit === n} onClick={() => setR({ ...r, newcomerLimit: n })}>{n}</Chip>)}
        </div>
      </div>
      <div className={field}><span className={label}>Repositories</span>
        <div className="min-w-0 space-y-1.5">
          {tracked.error && <ErrorLine message={tracked.error.message} onRetry={tracked.refresh} />}
          <div className="flex flex-wrap gap-1.5">
            {repos.length > 1 && <Chip on={allOn} onClick={() => setR({ ...r, repos: allOn ? [] : repos })}>All</Chip>}
            {repos.map((repo) => <Chip key={repo} on={has(repo)} onClick={() => toggleRepo(repo)}>{repo}</Chip>)}
          </div>
        </div>
      </div>
      <p className="fs-12 text-[var(--muted)]">Drafts, bots and people with a role in the repo are skipped. Rules check what the description shows, not who or what wrote the code.</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" disabled={busy || needsRepo} onClick={save}>{busy ? 'Saving…' : 'Save rules'}</Button>
        <Button variant="subtle" onClick={onDone}>Cancel</Button>
        {needsRepo && <span className="fs-12-5 text-[var(--muted)]">Choose at least one repository.</span>}
      </div>
    </div>
  );
}

const STATUS = {
  absent: ['gray', 'Not added'],
  current: ['green', 'Up to date'],
  outdated: ['amber', 'File differs from your rules'],
};

function WorkflowRepo({ repo }) {
  const [open, setOpen] = useState(false);
  const q = useQuery(keys.prWorkflow(repo), () => workApi.prWorkflow(repo), { staleMs: 60_000 });
  const d = q.data;
  const copy = async () => {
    try { await navigator.clipboard.writeText(d.file); toast.success('File copied. Paste it on GitHub.'); }
    catch { setOpen(true); toast.error('Could not copy. Select the text below instead.'); }
  };
  return (
    <li className="py-2.5 border-b border-[var(--line-soft)] last:border-b-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mono fs-12-5 min-w-0 truncate">{repo}</span>
        {d && <Tag color={STATUS[d.status][0]}>{STATUS[d.status][1]}</Tag>}
        {d?.private && <span className="fs-12 text-[var(--muted)]">Private: uses your Actions minutes</span>}
        {q.isLoading && <span className="fs-12 text-[var(--faint)]">Checking…</span>}
        {d && d.status !== 'current' && !d.archived && (
          <span className="sm:ml-auto flex flex-wrap items-center gap-2">
            <Button size="sm" variant="subtle" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? 'Hide file' : 'Review file'}</Button>
            <Button size="sm" onClick={copy}><Copy className="w-3.5 h-3.5" /> Copy</Button>
            <ExtLink href={d.url} className="fs-12-5 text-[var(--link)]">{d.status === 'absent' ? 'New file on GitHub' : 'Edit on GitHub'}</ExtLink>
          </span>
        )}
      </div>
      {q.error && <ErrorLine message={q.error.message} onRetry={q.refresh} />}
      {open && d && <pre tabIndex={0} aria-label={`Workflow file for ${repo}`} className="mono fs-11 mt-2 p-3 max-h-72 overflow-auto rounded-md bg-[var(--inset)] border border-[var(--line)]">{d.file}</pre>}
    </li>
  );
}

function Automate({ repos }) {
  return (
    <div className="mt-4 pt-4 border-t border-[var(--line)]">
      <p className="fs-13 text-[var(--text-2)] max-w-2xl">
        Let GitHub ask for you. Copy the file, paste it on GitHub and commit it. From then on, a pull request that misses a rule gets one comment and a <span className="mono">needs-details</span> label. It never closes anything or runs the author’s code. Public repos run it free.
      </p>
      <ul className="mt-1">{repos.map((r) => <WorkflowRepo key={r} repo={r} />)}</ul>
    </div>
  );
}

/** Rules summary with the editor and the workflow files behind one click each. */
export function PrRulesCard({ onSaved }) {
  const q = useGoals();
  const [view, setView] = useState(null); // 'edit' | 'automate' | null
  if (q.error && !q.data) return <div className="px-5 pt-4"><ErrorLine message={q.error.message} onRetry={q.refresh} /></div>;
  if (!q.data) return null;
  const rules = { ...NONE, ...q.data.goals?.prRules };
  const on = hasRules(rules) && rules.repos.length > 0;
  const toggle = (v) => setView(view === v ? null : v);
  return (
    <div className="px-5 pt-4">
      <Card bodyClass="px-5 pb-4" icon={ListChecks} title={<span className="whitespace-nowrap">PR rules</span>} right={view !== 'edit' && (
        <span className="flex flex-wrap items-center gap-2">
          {on && <Button size="sm" variant="subtle" aria-expanded={view === 'automate'} onClick={() => toggle('automate')}>Automate</Button>}
          <Button size="sm" onClick={() => toggle('edit')}>{on ? 'Edit' : 'Set rules'}</Button>
        </span>
      )}>
        {view === 'edit'
          ? <RulesEditor initial={rules} onDone={() => setView(null)} onSaved={() => { q.refresh(); onSaved?.(); }} />
          : <p className="fs-13 text-[var(--text-2)] first-letter:uppercase">{on ? rulesSummary(rules) : 'Choose what a pull request needs before you review it. PRs that miss something are listed here with a reply ready to send.'}</p>}
        {view === 'automate' && on && <Automate repos={rules.repos} />}
      </Card>
    </div>
  );
}

/** What this PR misses, for the row's detail line. */
export function RuleTags({ check, askedAt }) {
  const names = (over) => check.missing.filter((m) => (m.id === 'newcomerLimit') === over).map((m) => m.label);
  const text = [names(false).length > 0 && `missing ${names(false).join(', ')}`, ...names(true)].filter(Boolean).join(' · ');
  return (
    <>
      <span className="text-[var(--amber)] first-letter:uppercase inline-block">{text}</span>
      {askedAt && <span className="text-[var(--text-2)]">{timeAgo(askedAt) === 'now' ? 'Asked just now' : `Asked ${timeAgo(askedAt)} ago`}</span>}
    </>
  );
}

/** Editable reply asking for the missing details. Posts only on Send. */
export function RuleReply({ r, onClose, onSent }) {
  const [text, setText] = useState(r.ruleCheck.reply);
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try {
      // The hidden marker lets the list, and the workflow, see that you already asked.
      const res = await workApi.comment(r.owner, r.repo, r.number, `${text.trim()}\n\n${r.ruleCheck.marker}`);
      toast.success('Posted on GitHub', { action: { label: 'View', onClick: () => window.open(res.url, '_blank', 'noopener') } });
      invalidate(keys.thread(r.owner, r.repo, r.number));
      onSent();
    } catch (e) { toast.error(e.message); setBusy(false); }
  };
  return (
    <div className="px-5 py-3 border-b border-[var(--line-soft)] bg-[var(--inset)] space-y-2">
      <Textarea rows={9} value={text} onChange={(e) => setText(e.target.value)} aria-label={`Reply to ${r.repo}#${r.number}`} autoFocus />
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" disabled={busy || !text.trim()} onClick={send}><Send className="w-3.5 h-3.5" /> {busy ? 'Posting…' : 'Comment on GitHub'}</Button>
        <Button variant="subtle" onClick={onClose}>Cancel</Button>
        <span className="fs-12 text-[var(--muted)]">Public, posted as you to @{r.author}</span>
      </div>
    </div>
  );
}
