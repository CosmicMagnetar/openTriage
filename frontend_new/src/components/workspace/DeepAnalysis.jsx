/**
 * In-depth analysis of a repo, an issue or a pull request with the user's own
 * AI key. The server reads the source and removes claims it cannot find in it;
 * each claim here links to the exact lines.
 */
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { workApi } from '../../services/workApi';
import { providerName, useAiKey } from './aiAnalysis';
import { Block, Button, ExtLink, Tag } from './ui';

const COPY = {
  repo: {
    run: 'Analyse this repo',
    about: 'How it is built, how requests move through the code, likely risks and where to start.',
    task: (ref) => `Analyse the repository ${ref} in this folder. Read the code first. Explain its architecture, entry points and main flows, then list likely bugs, security risks and missing tests, and suggest where a new contributor can start. Give a file and line for every claim.`,
  },
  issue: {
    run: 'Plan this issue',
    about: 'The likely cause, the code involved, the changes to make and the tests to write.',
    task: (ref, url) => `Plan a fix for ${ref} (${url}). Read the issue and the relevant code. Explain the likely cause, the files involved, the changes step by step and the tests to write. Give a file and line for every claim. Do not change any files yet.`,
  },
  pr: {
    run: 'Review this pull request',
    about: 'What it changes, what could break, missing tests and problems on specific lines. Nothing is posted.',
    task: (ref, url) => `Review pull request ${ref} (${url}). Read the diff and the code around it. Explain what changes, what could break, and which tests are missing. Give a file and line for every problem. Do not post anything.`,
  },
};
const SEVERITY = { high: 'red', medium: 'amber', low: 'gray' };

const pause = (ms) => new Promise((done) => { setTimeout(done, ms); });

/** What the server is doing, in the order it happens. */
const STAGE = {
  finding: 'Finding the relevant files…',
  choosing: 'Reading the main files while the AI picks which others it needs…',
  reading: 'Reading the source…',
  writing: 'Writing the report. This is the longest step.',
};

/** Ask for a report and keep checking until it is ready. Checking never starts a second run. */
export async function runAnalysis(job, stopped = () => false, wait = pause, onStage = () => {}) {
  let result = await workApi.analysis({ ...job, seen: '' });
  let misses = 0;
  while (result.working && !stopped()) {
    if (result.stage) onStage(result.stage);
    // Short: the server holds each check until something changes.
    await wait(500);
    if (stopped()) break;
    try {
      result = await workApi.analysis({ ...job, fresh: undefined, check: true, seen: result.stage ?? '' });
      misses = 0;
    } catch (e) {
      // A dropped connection is worth another try; an answer from the server is not.
      if (!/network|timeout/i.test(e.message) || ++misses > 3) throw e;
    }
  }
  return result;
}

function Evidence({ items }) {
  return (
    <ul className="mt-1 space-y-1">
      {items.map((e) => (
        <li key={e.url}>
          <details>
            <summary className="cursor-pointer fs-12 [overflow-wrap:anywhere]">
              <ExtLink href={e.url} className="mono text-[var(--link)]">{e.path}:{e.start}{e.end > e.start ? `-${e.end}` : ''}</ExtLink>
              {e.inDiff && <span className="ml-2 text-[var(--muted)]">changed here</span>}
            </summary>
            <pre className="mono fs-12 mt-1 p-2 rounded-md bg-[var(--inset)] border border-[var(--line-soft)] overflow-x-auto">{e.quote}</pre>
          </details>
        </li>
      ))}
    </ul>
  );
}

function Heading({ children }) {
  return <h4 className="fs-13 font-semibold mb-1.5 text-[var(--text)]">{children}</h4>;
}

function TextList({ title, items }) {
  return items.length > 0 && <div><Heading>{title}</Heading><ul className="list-disc pl-5 space-y-1">{items.map((t) => <li key={t}>{t}</li>)}</ul></div>;
}

export function ReportView({ data }) {
  const { report: r, coverage: c } = data;
  const copy = async (f) => {
    const e = f.evidence[0];
    try {
      await navigator.clipboard.writeText(`\`${e.path}:${e.start}\` ${f.title}\n\n${f.detail}${f.fix ? `\n\nSuggestion: ${f.fix}` : ''}`);
      toast.success('Comment copied');
    } catch { toast.error('Your browser blocked copying'); }
  };
  return (
    <div className="space-y-5 fs-13 text-[var(--text-2)] [overflow-wrap:anywhere]">
      <p className="fs-13-5 text-[var(--text)]">{r.summary}</p>
      {r.sections.map((s) => (
        <div key={s.title}>
          <Heading>{s.title}</Heading>
          <ul className="space-y-2.5">{s.points.map((p) => <li key={p.text}>{p.text}<Evidence items={p.evidence} /></li>)}</ul>
        </div>
      ))}
      {r.steps.length > 0 && (
        <div>
          <Heading>Steps</Heading>
          <ol className="list-decimal pl-5 space-y-1.5">{r.steps.map((s) => <li key={s.text}>{s.text}{s.path && <span className="mono fs-12 text-[var(--muted)]"> · {s.path}{s.isNew ? ' (new file)' : ''}</span>}</li>)}</ol>
        </div>
      )}
      <div>
        <Heading>{data.kind === 'issue' ? 'Risks to watch' : 'Findings'}</Heading>
        {r.findings.length === 0 ? <p className="text-[var(--muted)]">None found in the files that were read.</p> : (
          <ul className="space-y-3">
            {r.findings.map((f) => (
              <li key={f.title + f.evidence[0].url} className="border border-[var(--line-soft)] rounded-md p-3">
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <Tag color={SEVERITY[f.severity]}>{f.severity}</Tag>
                  <span className="font-medium text-[var(--text)]">{f.title}</span>
                  <span className="fs-12 text-[var(--muted)]">{f.category} · {f.confidence} confidence</span>
                </div>
                <p>{f.detail}</p>
                {f.fix && <p className="mt-1"><span className="font-medium">Suggestion:</span> {f.fix}</p>}
                <Evidence items={f.evidence} />
                {data.kind === 'pr' && <Button size="sm" className="mt-2" onClick={() => copy(f)}>Copy as comment</Button>}
              </li>
            ))}
          </ul>
        )}
      </div>
      <TextList title="Tests worth adding" items={r.tests} />
      <TextList title="Open questions" items={r.questions} />
      <details className="fs-12 text-[var(--muted)]">
        <summary className="cursor-pointer">
          Read {c.files.length} of {c.readable} source files at {data.sha.slice(0, 7)}{c.partial ? ' (very large; GitHub listed only part of it)' : ''}
          {r.dropped > 0 ? ` · ${r.dropped} ${r.dropped === 1 ? 'claim' : 'claims'} removed because the quoted code was not found` : ''}
        </summary>
        <ul className="mono mt-1 space-y-0.5">{c.files.map((f) => <li key={f.path}>{f.path}{f.clipped ? ' (first part)' : ''}</li>)}</ul>
      </details>
    </div>
  );
}

export default function DeepAnalysis({ owner, repo, kind, number }) {
  const navigate = useNavigate();
  const key = useAiKey();
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [stage, setStage] = useState('');
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => { gone.current = true; };
  }, []);

  const copy = COPY[kind];
  const ref = kind === 'repo' ? `${owner}/${repo}` : `${owner}/${repo}#${number}`;
  const url = `https://github.com/${owner}/${repo}/${kind === 'pr' ? 'pull' : 'issues'}/${number}`;
  const run = async ({ fresh = false, quick = false } = {}) => {
    setBusy(true);
    setStage('');
    setError('');
    try {
      const result = await runAnalysis({ repo: `${owner}/${repo}`, kind, number, fresh, quick }, () => gone.current, undefined, (s) => { if (!gone.current) setStage(s); });
      if (!gone.current && result.report) setData(result);
    } catch (e) {
      if (!gone.current) setError(e.message);
    }
    if (!gone.current) setBusy(false);
  };
  const progress = `${STAGE[stage] ?? 'Starting…'} You can leave this page and come back.`;
  const local = <Button onClick={() => navigate('/dashboard/workshop', { state: { task: copy.task(ref, url) } })}>Analyse with my harness</Button>;

  return (
    <Block title="In-depth analysis">
      {!data && (
        <>
          <p className="fs-13 text-[var(--text-2)] mb-2.5">{copy.about} Reads the source, and links each finding to the code behind it.</p>
          <div className="flex flex-wrap items-center gap-2">
            {key.data?.set && <Button variant="primary" onClick={() => run()} disabled={busy}><Sparkles className="w-3.5 h-3.5" /> {busy ? 'Working…' : copy.run}</Button>}
            {key.data?.set && !busy && <Button onClick={() => run({ quick: true })}>Quick report</Button>}
            {local}
          </div>
          <p role="status" className="fs-12 text-[var(--muted)] mt-2">
            {busy ? progress : key.data?.set
              ? `Sends source files to ${providerName(key.data)} on your key: up to 40 files in at most 2 requests, or 16 shortened files in 1 request for a quick report. The result is saved for this version.`
              : <>To run it here, add your own AI key in <button onClick={() => navigate('/dashboard/settings#ai')} className="text-[var(--link)] hover:underline">Settings</button>. Your harness needs no key here.</>}
          </p>
        </>
      )}
      {data && (
        <>
          <ReportView data={data} />
          <div className="flex flex-wrap items-center gap-2 mt-4">
            {data.quick && <Button size="sm" variant="primary" onClick={() => run()} disabled={busy}>Run the full report</Button>}
            <Button size="sm" onClick={() => run({ fresh: true, quick: data.quick })} disabled={busy}>{busy ? 'Working…' : 'Run again'}</Button>
            {busy && <span role="status" className="fs-12 text-[var(--muted)]">{progress}</span>}
            <span className="fs-12 text-[var(--muted)]">{data.quick ? 'Quick report from a small part of the code, by' : 'By'} {data.model}. AI can be wrong, so check the linked code before acting.</span>
          </div>
        </>
      )}
      {error && <p role="alert" className="mt-2 fs-12-5 text-[var(--red)]">{error}</p>}
    </Block>
  );
}
