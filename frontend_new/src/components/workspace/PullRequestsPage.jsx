/**
 * Pull requests in repos you maintain, grouped by what they need next.
 * Maintainers can also set PR rules and work through the PRs that miss them.
 * (Contributors get My work instead; this page also works for them.)
 */
import { Fragment, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import useAuthStore from '../../stores/authStore';
import { keys, workApi } from '../../services/workApi';
import { REFRESH_MS, useQuery } from '../../lib/query';
import { useListNav } from './useWorkspace';
import { Button, Empty, ErrorLine, Page, ListEnd, SectionLabel, Segments, SkeletonRows } from './ui';
import { PRRow, prBucket, prItem } from './prRows';
import { PrRulesCard, RuleReply, RuleTags } from './prRules';

const ORDER = ['Ready to merge', 'Needs review or reply', 'Waiting on author', 'Stalled or other', 'In progress', 'Drafts'];
const idOf = (r) => `${r.owner}/${r.repo}#${r.number}`;

export default function PullRequestsPage() {
  const navigate = useNavigate();
  const { user, role } = useAuthStore();
  const scope = role === 'MAINTAINER' ? 'maintainer' : 'mine';
  const q = useQuery(keys.prs(scope), (o) => workApi.prs(scope, o), { staleMs: REFRESH_MS });

  const [filter, setFilter] = useState('all');
  const [replying, setReplying] = useState(null);
  const [asked, setAsked] = useState({}); // sent just now, before GitHub's list catches up

  const all = useMemo(() => (scope === 'maintainer' ? q.data?.rows : q.data?.mine) ?? [], [q.data, scope]);
  const missing = useMemo(() => all.filter((r) => r.ruleCheck), [all]);
  // Fixing the last one empties the filter, so fall back to the full list.
  const onlyMissing = filter === 'missing' && missing.length > 0;
  const rows = onlyMissing ? missing : all;
  const groups = useMemo(() => {
    const g = new Map();
    for (const r of rows) {
      const b = prBucket(r);
      if (!g.has(b)) g.set(b, []);
      g.get(b).push(r);
    }
    return ORDER.filter((k) => g.has(k)).map((k) => [k, g.get(k)]);
  }, [rows]);
  const flat = useMemo(() => groups.flatMap(([, list]) => list), [groups]);
  const items = useMemo(() => flat.map(prItem), [flat]);
  const { index, setIndex, open } = useListNav(items, { onRefresh: q.refresh });

  let i = -1;
  return (
    <Page title="Pull requests" count={q.data ? all.length : undefined}
      subtitle={scope === 'maintainer' ? 'Open PRs in your repositories, grouped by what they need next.' : 'Your open pull requests.'}
      refreshing={q.isRefreshing} updatedAt={q.updatedAt} onRefresh={q.refresh}
      toolbar={missing.length > 0 && (
        <Segments value={onlyMissing ? 'missing' : 'all'} onChange={setFilter}
          options={[{ value: 'all', label: 'All', count: all.length }, { value: 'missing', label: 'Missing details', count: missing.length }]} />
      )}>
      {scope === 'maintainer' && !q.data?.hint && <PrRulesCard onSaved={q.refresh} />}
      {q.error && <ErrorLine message={q.error.message} onRetry={q.refresh} />}
      {q.isLoading && <SkeletonRows n={8} />}
      {q.data?.hint && (
        <Empty art="start" title="No repositories tracked" action={<Button onClick={() => navigate('/dashboard/settings')}>Track a repository</Button>} />
      )}
      {q.data && !q.data.hint && rows.length === 0 && <Empty title="No open pull requests" />}
      {groups.map(([label, list]) => (
        <Fragment key={label}>
          <SectionLabel right={<span className="mono fs-11 text-[var(--faint)]">{list.length}</span>}>{label}</SectionLabel>
          {list.map((r) => {
            i += 1;
            const at = i;
            const id = idOf(r);
            const askedAt = asked[id] ?? r.ruleCheck?.askedAt;
            return (
              <Fragment key={id}>
                <PRRow r={r} i={at} selected={at === index} me={user?.username}
                  note={r.ruleCheck && <RuleTags check={r.ruleCheck} askedAt={askedAt} />}
                  action={r.ruleCheck && replying !== id && (
                    <Button size="sm" variant={askedAt ? 'subtle' : 'ghost'} onKeyDown={(e) => e.stopPropagation()}
                      onClick={(e) => { e.stopPropagation(); setReplying(id); }}>{askedAt ? 'Ask again' : 'Reply'}</Button>
                  )}
                  onOpen={() => { setIndex(at); open(items[at]); }} />
                {r.ruleCheck && replying === id && (
                  <RuleReply r={r} onClose={() => setReplying(null)}
                    onSent={() => { setAsked((m) => ({ ...m, [id]: new Date().toISOString() })); setReplying(null); q.refresh(); }} />
                )}
              </Fragment>
            );
          })}
        </Fragment>
      ))}
      <ListEnd count={rows.length} />
    </Page>
  );
}
