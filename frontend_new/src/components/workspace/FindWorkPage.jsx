/**
 * Find work: "For you" (from your languages and the repos you know) or an
 * open-ended Search. Both rank unclaimed issues by how safe they are to pick up.
 */
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, SlidersHorizontal } from 'lucide-react';
import { keys, parseGitHubRef, workApi } from '../../services/workApi';
import { useQuery } from '../../lib/query';
import { prefetchItem, useItemPanel, useListNav } from './useWorkspace';
import {
  AVAILABILITY, Button, Dot, Pulse, Empty, ErrorLine, Input, Page, RESPONSIVENESS, Ref, Row, Segments, SkeletonRows, Stagger,
  StaggerItem, Tag, VERDICT, timeAgo,
} from './ui';
import { InterestsEditor, OpportunityRows, useSignals, useOpportunities } from './opportunities';
import { GoalsStrip, RepoRecommendations, useGoals } from './forYou';

import { levelTitle } from './badges/registry';
import usePrefs from '../../stores/prefsStore';

function ContributorRange({ search }) {
  const journey = useQuery(keys.journey(), o => workApi.journey(o), { staleMs: 30 * 60_000 });
  const goals = useGoals().data?.goals;
  const signals = useSignals().data;
  const preferred = usePrefs(s => s.languages);
  const languages = [...new Set([...(goals?.languages ?? []), ...preferred, ...(signals?.languages ?? []).map(l => l.name)])];
  const level = journey.data?.level;
  const merged = journey.data?.stats?.prsMerged;
  const small = goals?.hoursPerWeek === 2 || !merged;
  const size = goals?.issueSize || (small ? 'small' : 'medium');
  const label = { small: 'good first issue', medium: 'help wanted', large: 'size/L' }[size];
  const reason = goals?.issueSize ? 'Based on your saved preference' : goals?.hoursPerWeek === 2 ? 'With two hours a week' :
    merged ? 'With merged PRs behind you' : 'For a low-commitment start';
  return (
    <section className="py-3 flex flex-col gap-2 fs-13" aria-label="Your contribution range">
      {level && <strong>Level {level.level} · {levelTitle(level.level)} · {level.xp} XP · {level.nextXp - level.xp} XP to the next level</strong>}
      <p className="text-[var(--text-2)]">{reason}, try {size} issues. Search by a common label, then check the scope and pickup advice.</p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => search(label, '')}>Search “{label}”</Button>
        {languages.slice(0, 3).map(language => (
          <Button key={language} onClick={() => search(label, language)}>{language} · {label}</Button>
        ))}
      </div>
    </section>
  );
}

const FIELDS = ['q', 'language', 'label', 'repo'];

export default function FindWorkPage() {
  const [params, setParams] = useSearchParams();
  const { open: openItem } = useItemPanel();
  const filters = useMemo(() => {
    const f = {};
    for (const k of FIELDS) if (params.get(k)) f[k] = params.get(k);
    if (params.get('newcomer') === 'false') f.newcomer = 'false';
    return f;
  }, [params]);
  const mode = params.get('mode') ?? (Object.keys(filters).length ? 'search' : 'for');
  const [draft, setDraft] = useState(() => ({ q: '', language: '', label: '', repo: '', ...filters }));
  const [tuning, setTuning] = useState(false);

  const opp = useOpportunities();
  const search = useQuery(mode === 'search' ? keys.find(filters) : null, (o) => workApi.findWork(filters, o), { staleMs: 5 * 60_000 });
  const q = mode === 'search' ? search : opp;
  const repos = mode === 'repos';
  const results = useMemo(() => q.data?.results ?? [], [q.data]);
  const items = useMemo(() => results.map((r) => ({ kind: 'issue', owner: r.owner, repo: r.repo, number: r.number })), [results]);
  const { index, setIndex, open } = useListNav(items, { onRefresh: q.refresh });

  const apply = (next, nextMode = 'search') => {
    const p = new URLSearchParams();
    p.set('mode', nextMode);
    for (const k of FIELDS) if (next[k]) p.set(k, next[k]);
    if (next.newcomer === 'false') p.set('newcomer', 'false');
    const keepItem = params.get('item');
    if (keepItem) p.set('item', keepItem);
    setParams(p);
  };

  const submit = (e) => {
    e.preventDefault();
    const ref = parseGitHubRef(draft.q);
    if (ref?.number) return openItem({ kind: ref.kind ?? 'issue', owner: ref.owner, repo: ref.repo, number: ref.number });
    const next = ref ? { ...draft, q: '', repo: `${ref.owner}/${ref.repo}` } : draft;
    setDraft(next);
    apply(next);
  };

  const set = (k) => (e) => setDraft((d) => ({ ...d, [k]: e.target.value }));

  return (
    <Page
      title="Find work"
      count={!repos && q.data ? results.length : undefined}
      subtitle={repos
        ? 'Open-source projects ranked for you, from your GitHub activity and what you are looking for. Each one says why.'
        : mode === 'for'
          ? 'Unclaimed issues in repos you know and languages you use. Hover a row and press × to hide a repo.'
          : 'Open issues nobody is on yet, ranked by how safe they are to pick up.'}
      refreshing={!repos && q.isRefreshing}
      updatedAt={repos ? undefined : q.updatedAt}
      onRefresh={repos ? undefined : q.refresh}
      toolbar={
        <div className="flex flex-wrap items-center gap-2 w-full">
          <Segments value={mode} onChange={(m) => apply(m === 'search' ? draft : {}, m)}
            options={[{ value: 'for', label: 'For you' }, { value: 'repos', label: 'Repos' }, { value: 'search', label: 'Search' }]} />
          {repos ? null : mode === 'for' ? (
            <Button variant="subtle" onClick={() => setTuning((t) => !t)}><SlidersHorizontal className="w-3.5 h-3.5" /> {tuning ? 'Done' : 'Tune'}</Button>
          ) : (
            <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2 top-1/2 -translate-y-1/2 text-[var(--faint)]" />
                <Input value={draft.q} onChange={set('q')} placeholder="Keywords or paste an issue URL" className="pl-7 w-64" />
              </div>
              <Input value={draft.language} onChange={set('language')} placeholder="Language" className="w-28" />
              <Input value={draft.label} onChange={set('label')} placeholder="Label" className="w-32" />
              <Input value={draft.repo} onChange={set('repo')} placeholder="owner/repo" className="w-36" />
              <Segments value={draft.newcomer === 'false' ? 'all' : 'new'}
                onChange={(v) => { const next = { ...draft, newcomer: v === 'all' ? 'false' : undefined }; setDraft(next); apply(next); }}
                options={[{ value: 'new', label: 'Newcomer-friendly' }, { value: 'all', label: 'Any label' }]} />
              <Button variant="primary">Search</Button>
            </form>
          )}
        </div>
      }
    >
      {repos && (
        <div className="px-6 py-5 space-y-4">
          <GoalsStrip />
          <RepoRecommendations />
        </div>
      )}
      {mode === 'for' && (
        <div className="px-5 pt-3">
          <GoalsStrip />
        </div>
      )}
      {mode === 'for' && tuning && (
        <div className="px-5 py-4 border-b border-[var(--line-soft)] bg-[var(--panel)]"><InterestsEditor /></div>
      )}
      {!repos && <>
      {q.error && <ErrorLine message={q.error.message} onRetry={q.refresh} />}
      {q.isLoading && <SkeletonRows n={8} />}
      {q.data && results.length === 0 && (
        <Empty art="search" title="No unclaimed issues match"
          action={mode === 'for' ? <Button onClick={() => setTuning(true)}>Add languages or repos</Button> : null}>
          {mode === 'for' ? 'Add a language or a repo you like and we will look there.' : 'Try a broader label or language, or switch to “Any label”.'}
        </Empty>
      )}

      {mode === 'for' ? (
        <OpportunityRows results={results} selectedIndex={index} onOpen={(at, item) => { setIndex(at); open(item); }} />
      ) : (
        <Stagger>
          {results.map((r, i) => {
            const verdict = VERDICT[r.pickup.verdict];
            const avail = AVAILABILITY[r.availability.status] ?? { label: r.availability.status, color: 'gray' };
            const resp = r.responsiveness ? RESPONSIVENESS[r.responsiveness.level] : null;
            const warning = r.pickup.warnings[0];
            return (
              <StaggerItem key={`${r.owner}/${r.repo}#${r.number}`}>
                <Row id={`row-${i}`} selected={i === index}
                  onClick={() => { setIndex(i); open(items[i]); }}
                  onMouseEnter={() => prefetchItem(items[i])}
                  lead={<Pulse color={verdict.color} title={verdict.label} />}
                  title={r.title}
                  meta={<>
                    <Ref owner={r.owner} repo={r.repo} number={r.number} />
                    <Tag color={avail.color}>{avail.label}</Tag>
                    {resp && resp.color !== 'gray' && <Tag color={resp.color} title={r.responsiveness.summary}>{resp.label}</Tag>}
                    {r.newcomerLabels.slice(0, 2).map((l) => <Tag key={l}>{l}</Tag>)}
                    <span>{timeAgo(r.updatedAt)}</span>
                    {warning && <span className="text-[var(--amber)] truncate">! {warning}</span>}
                  </>}
                  right={<span className="mono text-[var(--text-2)]" title="Pick-up score">{r.pickup.score}</span>}
                />
              </StaggerItem>
            );
          })}
        </Stagger>
      )}
      {/* After the list: issues come first, ways to search for other ones second. */}
      {mode === 'for' && !q.isLoading && (
        <div className="px-5 py-3 border-t border-[var(--line-soft)]">
          <ContributorRange search={(label, language) => {
            const next = { label, language, q: '', repo: '', newcomer: 'false' };
            setDraft(next);
            apply(next);
          }} />
        </div>
      )}
      </>}
    </Page>
  );
}
