import ChallengeBuilder from './ChallengeBuilder';
import { useLocation } from 'react-router-dom';
import QuickFix from './QuickFix';
import { useEffect, useRef, useState } from 'react';
import useAuthStore from '../../stores/authStore';
import { Block, Button, Input, Page, Textarea } from './ui';
import helper from './workshop.mjs?raw';

const tasks = ['Fix an issue', 'Review a PR', 'Write tests', 'Draft documentation', 'Explain code'];

function download() {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([helper.replace('__WORKSHOP_ORIGIN__', location.origin)], { type: 'text/javascript' }));
  link.download = 'opentriage.mjs';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}

export default function WorkshopPage() {
  const { state, key } = useLocation();
  const username = useAuthStore(s => s.user?.username);
  return <Workshop key={username + key} initialTask={state?.task || ''} username={username} />;
}

function Workshop({ username, initialTask }) {
  const maintainer = useAuthStore(s => s.role === 'MAINTAINER');
  const key = 'ot.workshop.' + username;
  const [preferences, setPreferences] = useState(() => localStorage.getItem(key) || '');
  const [code, setCode] = useState('');
  const [session, setSession] = useState(null);
  const [task, setTask] = useState(initialTask);
  const pairing = useRef(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const generation = useRef(0);

  async function request(job) {
    const id = ++generation.current;
    const match = /^(\d{4,5})-([a-f0-9]{48})$/.exec(code.trim());
    if (!match) return setError('Paste the complete pairing code from your terminal.');
    setPending(true);
    try {
      const response = await fetch('http://127.0.0.1:' + match[1] + '/', {
        method: job ? 'POST' : 'GET',
        headers: { Authorization: 'Bearer ' + match[2] },
        body: job ? JSON.stringify(job) : undefined,
        credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(5000),
      });
      if (id !== generation.current) return;
      if (response.status === 409) return setError('Finish the current run first.');
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (id === generation.current) {
        setError('');
        setSession(data);
      }
    } catch {
      if (id !== generation.current) return;
      setSession(null);
      setError('Could not reach the helper. Check the code, terminal and browser permission for local network access.');
    } finally {
      if (id === generation.current) setPending(false);
    }
  }

  useEffect(() => {
    if (!session || pending) return;
    const timer = setTimeout(() => request(), session.busy ? 1200 : 15000);
    return () => clearTimeout(timer);
  }, [session, pending, code]);

  const disabled = pending || session?.busy;
  return (
    <Page title="Workshop" subtitle="Claude Code on your computer">
      <div className="px-6 pb-10 max-w-3xl fs-13 text-[var(--text-2)]">
        {maintainer && <ChallengeBuilder />}
        {!session ? (
          <>
          <QuickFix initialTask={initialTask} onLocal={value => {
            setTask(value);
            pairing.current?.focus();
          }} />
          <Block title="Connect a local project">
            {task && <p className="mb-3">Task ready for review after pairing. {task.length > 6000 && 'Shorten it before starting Claude.'}</p>}
            <ol className="list-decimal pl-5 flex flex-col gap-3">
              <li>Install Node 20+ and sign in to Claude Code. <Button onClick={download}>Download helper</Button></li>
              <li>Review the file, then run this from a trusted project folder.
                <pre className="my-2 p-3 bg-[var(--panel)] rounded-lg whitespace-pre-wrap break-all">node ~/Downloads/opentriage.mjs</pre>
                Tests use npm test. Append a command such as <code>python3 -m pytest</code> to override it.
              </li>
              <li>Paste the code below and allow local network access. Each run needs approval in your terminal. Test logs appear in this browser. Avoid printing secrets.</li>
            </ol>
            <form className="mt-4 flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); request(); }}>
              <Input ref={pairing} type="password" autoComplete="off" aria-label="Pairing code" placeholder="Pairing code" className="flex-1 min-w-0" value={code} disabled={pending} onChange={e => setCode(e.target.value)} />
              <Button variant="primary" disabled={pending || !code.trim()}>Connect</Button>
            </form>
          </Block>
          </>
        ) : (
          <>
            <Block title={session.project} right={<Button onClick={() => {
              generation.current++;
              setCode(''); setSession(null); setPending(false); setError(''); setTask('');
            }}>Disconnect</Button>}>
              Finish sessions in your terminal. Disconnect leaves running tasks alone. Stop the helper with Ctrl+C to revoke the code.
            </Block>
            <Block title="Work with Claude">
              <div className="flex flex-wrap gap-2 mb-3">
                {tasks.map(t => <Button size="sm" key={t} onClick={() => setTask(t + ' — ' + task.replace(/^.*? — /, ''))}>{t}</Button>)}
              </div>
              <Textarea rows={4} aria-label="Task" className="w-full" placeholder="Describe a change or paste a GitHub issue or PR link…" maxLength={6000} value={task} onChange={e => setTask(e.target.value)} />
              {task.length + preferences.length > 5900 && <p role="alert">Shorten your task and instructions to 5,900 characters.</p>}
              <details className="my-3">
                <summary className="cursor-pointer">Personal instructions · saved in this browser</summary>
                <Textarea rows={2} className="w-full mt-2" aria-label="Personal instructions" placeholder="Explain tradeoffs, use pytest, keep diffs small…" maxLength={1000} value={preferences} onChange={e => {
                  setPreferences(e.target.value);
                  localStorage.setItem(key, e.target.value);
                }} />
              </details>
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" disabled={disabled || !task.trim() || task.length + preferences.length > 5900} onClick={() => request({ kind: 'claude', prompt: ('OpenTriage task: ' + task.trim() + '\nPreferences: ' + preferences + '\nAsk before publishing or pushing.').replace(/[\t\r]/g, ' ') })}>Open in Claude Code</Button>
                <Button disabled={disabled} onClick={() => request({ kind: 'test', prompt: '' })}>Run tests</Button>
              </div>
              <p className="mono mt-2 break-all">{session.test}</p>
            </Block>
            <Block title="Recent runs">
              <p role="status">{session.busy ? 'Continue in your terminal.' : 'Ready for a task.'}</p>
              {session.runs.map(run => (
                <div key={run.time} className="py-3 border-b border-[var(--line-soft)]">
                  <p className="break-words">{run.title}</p>
                  <p className="fs-12 text-[var(--muted)]">{new Date(run.time).toLocaleTimeString()} · {run.status}</p>
                  {run.output && <details><summary className="cursor-pointer">Latest test output</summary>
                    <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all">{run.output}</pre>
                  </details>}
                </div>
              ))}
            </Block>
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    </Page>
  );
}
