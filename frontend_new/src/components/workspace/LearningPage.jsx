/**
 * Learning: a private look back at your own pull requests. Where you worked,
 * what reviewers asked for, whether that came up less later, and your own
 * words. No scores: it says what happened, and what you learned is yours to write.
 */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, PenLine, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { keys, workApi } from '../../services/workApi';
import { fetchQuery, useQuery } from '../../lib/query';
import { useAiKey } from './aiAnalysis';
import { Button, Card, Dot, Empty, ErrorLine, ExtLink, Page, SkeletonRows, Tag, Textarea } from './ui';

const SHOWN = 10;
const NOTE_MAX = 2000;
const VERDICTS = {
  less: ['green', 'Came up less'],
  more: ['amber', 'Came up more'],
  same: ['gray', 'About the same'],
  not_enough: ['gray', 'Not enough yet'],
};
const STATE_COLOR = { merged: 'purple', closed: 'red', open: 'green' };

const day = (iso) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const reload = () => fetchQuery(keys.learning(), (o) => workApi.learning(o));

function Trend({ trend }) {
  if (!trend.reviewed) {
    return (
      <p className="fs-13-5 text-[var(--text-2)]">
        No one has reviewed these pull requests yet. Once people do, this shows what they ask for and whether it comes up less over time. Bot reviews are not counted.
      </p>
    );
  }
  return (
    <>
      {trend.themes.length === 0 && <p className="fs-13-5 text-[var(--text-2)]">People reviewed {plural(trend.reviewed, 'pull request')}. No comment matched a theme so far.</p>}
      <ul className="divide-y divide-[var(--line-soft)]">
        {trend.themes.map((t) => {
          const [color, label] = VERDICTS[t.verdict];
          return (
            <li key={t.theme} className="py-2.5 grid gap-x-4 gap-y-0.5 sm:grid-cols-[170px_1fr_auto] items-baseline">
              <span className="fs-14 font-medium">{t.label}</span>
              <span className="fs-13 text-[var(--text-2)] tnum">
                {trend.ready
                  ? `${t.earlier} of ${trend.earlierTotal} earlier pull requests, ${t.later} of ${trend.laterTotal} later`
                  : `Asked for in ${t.earlier + t.later} of ${plural(trend.reviewed, 'pull request')}`}
              </span>
              {trend.ready && <span className="fs-13 inline-flex items-center gap-1.5"><Dot color={color} />{label}</span>}
            </li>
          );
        })}
      </ul>
      <p className="fs-12-5 text-[var(--muted)] mt-3">
        {trend.ready
          ? 'Compares your earlier and later pull requests that people reviewed. Later ones may be smaller or in other projects.'
          : `Comparing over time needs ${trend.needed} pull requests reviewed by people. You have ${trend.reviewed}.`}
      </p>
    </>
  );
}

function Line({ label, children }) {
  return (
    <div className="grid gap-x-4 gap-y-1 sm:grid-cols-[96px_1fr]">
      <h3 className="fs-13 text-[var(--muted)]">{label}</h3>
      <div className="min-w-0 fs-13-5">{children}</div>
    </div>
  );
}

function Areas({ pr }) {
  const top = pr.areas.slice(0, 5);
  const rest = pr.areas.length - top.length;
  if (!top.length) return <span className="text-[var(--muted)]">Only generated files, or none.</span>;
  return (
    <>
      <span className="flex flex-wrap gap-x-4 gap-y-1">
        {top.map((a) => (
          <span key={a.name} className="[overflow-wrap:anywhere]">
            {a.name} <span className="text-[var(--muted)] tnum">{plural(a.files, 'file')}</span>
            {a.isNew && <span className="text-[var(--hue)]" title="Not touched by your older pull requests to this repository that are loaded here"> first time here</span>}
          </span>
        ))}
        {rest > 0 && <span className="text-[var(--muted)]">and {rest} more</span>}
      </span>
      {pr.fileCount > pr.filesRead && <span className="block fs-12-5 text-[var(--muted)] mt-0.5">From the first {pr.filesRead} of {pr.fileCount} files.</span>}
    </>
  );
}

function Quote({ f, children }) {
  return (
    <li className="py-2 first:pt-0 last:pb-0">
      <p className="whitespace-pre-line line-clamp-4 [overflow-wrap:anywhere]">{f.body}</p>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 fs-12-5 text-[var(--muted)]">
        {children}
        <ExtLink href={f.url}>@{f.author}</ExtLink>
        {f.path && <span className="mono fs-12 [overflow-wrap:anywhere]">{f.path}</span>}
      </div>
    </li>
  );
}

function Note({ pr, save, busy }) {
  const [draft, setDraft] = useState(null); // null: not editing
  const note = pr.note;
  const has = Boolean(note?.learned || note?.different);
  if (!draft) {
    return (
      <div>
        {note?.learned && <p className="whitespace-pre-line [overflow-wrap:anywhere]">{note.learned}</p>}
        {note?.different && <p className="whitespace-pre-line [overflow-wrap:anywhere] mt-1.5"><span className="text-[var(--muted)]">Next time: </span>{note.different}</p>}
        <Button size="sm" variant={has ? 'subtle' : 'ghost'} className={has ? 'mt-1.5 -ml-2.5' : ''} onClick={() => setDraft({ learned: note?.learned ?? '', different: note?.different ?? '' })}>
          <PenLine className="w-3.5 h-3.5" /> {has ? 'Edit note' : 'Write a note'}
        </Button>
      </div>
    );
  }
  const field = (key, label) => (
    <label className="block">
      <span className="fs-13 text-[var(--text-2)]">{label}</span>
      <Textarea rows={3} maxLength={NOTE_MAX} value={draft[key]} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })} className="mt-1" />
    </label>
  );
  // The text stays in the boxes when saving fails.
  const submit = async (e) => { e.preventDefault(); if (await save(draft)) setDraft(null); };
  return (
    <form onSubmit={submit} className="space-y-3 max-w-2xl">
      {field('learned', 'What I learned')}
      {field('different', "What I'd do differently")}
      <div className="flex gap-2">
        <Button size="sm" variant="primary" disabled={busy}>{busy ? 'Saving' : 'Save note'}</Button>
        <Button size="sm" variant="subtle" type="button" disabled={busy} onClick={() => setDraft(null)}>Cancel</Button>
      </div>
    </form>
  );
}

function Summary({ pr }) {
  const key = useAiKey();
  const navigate = useNavigate();
  const [state, setState] = useState({});
  if (!key.data) return null;
  if (!key.data.set) {
    return <button onClick={() => navigate('/dashboard/settings#ai')} className="fs-13 text-[var(--link)] hover:underline">Add your AI key to get an optional summary</button>;
  }
  const run = async () => {
    setState({ busy: true });
    try { setState({ result: await workApi.learningSummary(pr.repo, pr.number) }); } catch (e) { setState({ error: e.message }); }
  };
  const r = state.result;
  if (!r) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" onClick={run} disabled={state.busy}><Sparkles className="w-3.5 h-3.5" /> {state.busy ? 'Reading the comments' : 'Summarise the review'}</Button>
        <span className="fs-12-5 text-[var(--muted)]">{state.error ?? 'Sends the review comments to your AI provider. Your note is not sent.'}</span>
      </div>
    );
  }
  return (
    <div>
      {r.points.length === 0 && <p>No point could be matched to a comment.</p>}
      <ul className="space-y-2">
        {r.points.map((p) => <li key={p.point}>{p.point}<span className="block fs-12-5 text-[var(--muted)] [overflow-wrap:anywhere]">“{p.quote}”</span></li>)}
      </ul>
      <p className="fs-12-5 text-[var(--muted)] mt-2">
        Written by {r.model} and not saved.{r.dropped > 0 && ` ${plural(r.dropped, 'point')} without a matching comment removed.`}
      </p>
    </div>
  );
}

function PullRequest({ pr, themes }) {
  const [busy, setBusy] = useState(false);
  const save = async (change) => {
    setBusy(true);
    try {
      await workApi.saveLearningNote({ repo: pr.repo, number: pr.number, learned: pr.note?.learned ?? '', different: pr.note?.different ?? '', themes: pr.note?.themes ?? {}, ...change });
    } catch (e) {
      toast.error(e.message);
      setBusy(false);
      return false;
    }
    await reload().catch(() => toast.error('Saved, but the page could not refresh.'));
    setBusy(false);
    return true;
  };
  return (
    <article className="card p-5 space-y-4" aria-label={pr.title}>
      <header>
        <h2 className="fs-15 font-semibold [overflow-wrap:anywhere]"><ExtLink href={pr.url}>{pr.title}</ExtLink></h2>
        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 fs-12-5 text-[var(--muted)]">
          <Tag color={STATE_COLOR[pr.state]}>{pr.state}</Tag>
          <span className="[overflow-wrap:anywhere]">{pr.repo} #{pr.number}</span>
          <span>{day(pr.endedAt ?? pr.createdAt)}</span>
        </p>
      </header>
      <Line label="Worked in"><Areas pr={pr} /></Line>
      {pr.asked.length > 0 && (
        <Line label="Reviewers">
          <ul className="divide-y divide-[var(--line-soft)]">
            {pr.asked.map((f) => (
              <Quote key={f.id} f={f}>
                <select value={f.theme} disabled={busy} aria-label={`Theme of @${f.author}'s comment`} title={f.corrected ? 'You chose this theme' : 'Sorted by word rules. Change it if it is wrong.'}
                  onChange={(e) => save({ themes: { ...pr.note?.themes, [f.id]: e.target.value } })}
                  className="ctl-sm px-1.5 rounded-md fs-12-5 bg-[var(--inset)] border border-[var(--line)] text-[var(--text)]">
                  {Object.entries(themes).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                </select>
              </Quote>
            ))}
          </ul>
        </Line>
      )}
      {pr.fromBots.length > 0 && (
        <Line label="From bots">
          <details>
            <summary className="cursor-pointer text-[var(--text-2)]">{plural(pr.fromBots.length, 'comment')}, not counted above</summary>
            <ul className="mt-2 divide-y divide-[var(--line-soft)]">{pr.fromBots.map((f) => <Quote key={f.id} f={f} />)}</ul>
          </details>
        </Line>
      )}
      <Line label="My note"><Note pr={pr} save={save} busy={busy} /></Line>
      {pr.asked.length + pr.fromBots.length > 0 && <Line label="AI summary"><Summary pr={pr} /></Line>}
    </article>
  );
}

export default function LearningPage() {
  const q = useQuery(keys.learning(), (o) => workApi.learning(o));
  const [all, setAll] = useState(false);
  const navigate = useNavigate();
  const d = q.data;
  const list = all ? d?.prs : d?.prs.slice(0, SHOWN);
  return (
    <Page title="Learning"
      subtitle="Where you worked, what reviewers asked for, and what you take from it."
      refreshing={q.isRefreshing} updatedAt={q.updatedAt} onRefresh={() => q.refresh().catch(() => {})}
      actions={<span className="fs-12-5 inline-flex items-center gap-1.5 text-[var(--muted)]"><Lock className="w-3.5 h-3.5" /> Only you can see this</span>}>
      <div className="px-8 py-6 space-y-4 max-w-5xl">
        {q.error && <ErrorLine message={q.error.message} onRetry={() => q.refresh().catch(() => {})} />}
        {q.staleError && <ErrorLine message={`Showing what was saved earlier. ${q.staleError.message}`} onRetry={() => q.refresh().catch(() => {})} />}
        {q.isLoading && <SkeletonRows />}
        {d?.prs.length === 0 && (
          <Empty art="start" title="Nothing to look back on yet" action={<Button variant="primary" onClick={() => navigate('/dashboard/find')}>Find work</Button>}>
            Your pull requests appear here once they are merged or someone reviews them.
          </Empty>
        )}
        {d?.prs.length > 0 && (
          <>
            <Card title="What reviewers ask you for"><Trend trend={d.trend} /></Card>
            {list.map((pr) => <PullRequest key={`${pr.repo}#${pr.number}`} pr={pr} themes={d.themes} />)}
            {d.prs.length > SHOWN && !all && <Button onClick={() => setAll(true)}>Show all {d.prs.length}</Button>}
            <p className="fs-12-5 text-[var(--muted)]">From your latest 60 pull requests on GitHub.</p>
          </>
        )}
      </div>
    </Page>
  );
}
