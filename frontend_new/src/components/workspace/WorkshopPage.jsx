import ChallengeBuilder from './ChallengeBuilder';
import HarnessChat from './HarnessChat';
import QuickFix from './QuickFix';
import { useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import useAuthStore from '../../stores/authStore';
import { pairFromLink, useHelper } from '../../lib/helper';
import { fetchQuery } from '../../lib/query';
import { keys, workApi } from '../../services/workApi';
import { findItem, STEPS, stepMessage } from '../../lib/learningSteps';
import { explainTestRun } from '../../lib/plainErrors';
import { Block, Button, Input, Page, Textarea } from './ui';
import helper from './workshop.mjs?raw';

const COMMAND = 'node ~/Downloads/opentriage.mjs';

function download() {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([helper.replace('__WORKSHOP_ORIGIN__', location.origin)], { type: 'text/javascript' }));
  link.download = 'opentriage.mjs';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}

function Command() {
  const [copied, setCopied] = useState(false);
  return (
    <div className="my-2 p-3 bg-[var(--panel)] rounded-lg flex flex-wrap items-center justify-between gap-2">
      <code className="mono break-all">{COMMAND}</code>
      <Button size="sm" onClick={async () => {
        try { await navigator.clipboard.writeText(COMMAND); setCopied(true); } catch { /* the command can still be selected */ }
      }}>{copied ? 'Copied' : 'Copy command'}</Button>
    </div>
  );
}

/** Pick an issue or PR and a step. It fills the message box; sending stays the person's click. */
function LearningSteps({ initialTask, link, setLink, setTask }) {
  const [reading, setReading] = useState(false);
  const item = findItem(link);
  const pick = async step => {
    const { owner, repo, number } = item;
    setReading(true);
    // Without the text the message still works: it tells the harness to ask for it.
    const thread = await fetchQuery(keys.thread(owner, repo, number), o => workApi.thread(owner, repo, number, o)).catch(() => null);
    setReading(false);
    setTask(draft => stepMessage(step, item, { thread, draft: draft === initialTask ? '' : draft }));
  };
  return (
    <div className="my-3">
      <label>Issue or pull request you are working on
        <Input className="w-full mt-1" value={link} onChange={e => setLink(e.target.value)} placeholder="Paste a GitHub link" />
      </label>
      <div className="flex flex-wrap gap-2 mt-2">
        {STEPS.map(step => (
          <Button size="sm" key={step.label} disabled={!item || reading} onClick={() => pick(step)}>{step.label}</Button>
        ))}
      </div>
      <p aria-live="polite" className="mt-2 fs-12 text-[var(--muted)]">
        {reading ? 'Reading it from GitHub…' : link.trim() && !item ? 'Use a full issue or pull request link, or owner/repo#12.' : 'Each step writes a message that asks your harness to explain and ask you questions, not to write the fix. Read it, then press Send.'}
      </p>
    </div>
  );
}

export default function WorkshopPage() {
  const { state, key, hash } = useLocation();
  const username = useAuthStore(s => s.user?.username);
  return <Workshop key={username + key + hash} initialTask={state?.task || ''} username={username} hash={hash} />;
}

function Workshop({ username, initialTask, hash }) {
  const maintainer = useAuthStore(s => s.role === 'MAINTAINER');
  const key = 'ot.workshop.' + username;
  const [preferences, setPreferences] = useState(() => localStorage.getItem(key) || '');
  const [code, setCode] = useState('');
  const [task, setTask] = useState(initialTask);
  const [link, setLink] = useState(() => {
    const found = findItem(initialTask);
    return found ? `${found.owner}/${found.repo}#${found.number}` : '';
  });
  const pairing = useRef(null);
  const [linkError] = useState(() => pairFromLink(username, hash)); // before useHelper, which connects with it
  const { session, events, error, connecting, connect, act, disconnect } = useHelper(username);

  return (
    <Page title="Workshop" subtitle="Understand an open source problem with the coding harness you already use">
      <div className="px-6 pb-10 max-w-3xl fs-13 text-[var(--text-2)]">
        {maintainer && <ChallengeBuilder />}
        {!session ? (
          <>
            <Block title="Connect your harness">
              {task && <p className="mb-3">Your task is ready. You can review it before sending.</p>}
              <p className="mb-3">For bigger changes. Your harness runs on your computer and uses the subscription or API key it is signed in with. No key is needed in OpenTriage.</p>
              <p className="mb-3">Works with Claude Code, Codex, Gemini CLI, OpenCode, Cursor, Copilot, Goose, Qwen Code and other harnesses that support the Agent Client Protocol.</p>
              <ol className="list-decimal pl-5 flex flex-col gap-3">
                <li>Install Node 20+ and sign in to your harness. <Button onClick={download}>Download helper</Button></li>
                <li>Review the file, then run this from a project folder you trust.
                  <Command />
                  Tests use npm test. Append a command such as <code>python3 -m pytest</code> to override it.
                </li>
                <li>Open the link it prints, and allow local network access if your browser asks. Or paste the code below.</li>
              </ol>
              <form className="mt-4 flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); connect(code); }}>
                <Input ref={pairing} type="password" autoComplete="off" aria-label="Pairing code" placeholder="Pairing code" className="flex-1 min-w-0" value={code} disabled={connecting} onChange={e => setCode(e.target.value)} />
                <Button variant="primary" disabled={connecting || !code.trim()}>Connect</Button>
              </form>
              {connecting && <p role="status" className="mt-2">Connecting to your computer. If your browser asks about local network access, allow it.</p>}
              <details className="mt-4">
                <summary className="cursor-pointer">What the harness can do</summary>
                <ul className="list-disc pl-5 mt-2 space-y-1">
                  <li>Each chat starts only after you type yes in your terminal.</li>
                  <li>It starts in the harness&apos;s read-only mode. The helper also refuses requests to edit files or run commands. A harness may still save notes in its own settings folder.</li>
                  <li>Edit mode needs a second yes. Commands the harness asks about are approved in the terminal, one at a time.</li>
                  <li>These limits rely on the harness following its own mode and settings. They are not a sandbox.</li>
                  <li>Chat stays between this page and your computer. Your harness sends messages and files it reads to its own model provider.</li>
                </ul>
              </details>
            </Block>
            <QuickFix initialTask={initialTask} onLocal={value => {
              setTask(value);
              pairing.current?.focus();
            }} />
          </>
        ) : (
          <>
            <HarnessChat session={session} events={events} act={act} task={task} setTask={setTask} preferences={preferences} />
            {session.chat && session.chat.status !== 'working' ? (
              <LearningSteps initialTask={initialTask} link={link} setLink={setLink} setTask={setTask} />
            ) : null}
            <details className="my-3">
              <summary className="cursor-pointer">Personal instructions · saved in this browser</summary>
              <Textarea rows={2} className="mt-2" aria-label="Personal instructions" placeholder="Explain tradeoffs, use pytest, keep diffs small…" maxLength={1000} value={preferences} onChange={e => {
                setPreferences(e.target.value);
                localStorage.setItem(key, e.target.value);
              }} />
            </details>
            <Block title={session.project} right={<Button size="sm" onClick={() => { disconnect(); setCode(''); }}>Disconnect</Button>}>
              <div className="flex flex-wrap items-center gap-2">
                <Button disabled={session.busy} onClick={() => act({ kind: 'test' })}>Run tests</Button>
                <span className="mono break-all">{session.test}</span>
              </div>
              {session.runs.map(run => (
                <div key={run.time} className="py-3 border-b border-[var(--line-soft)]">
                  <p className="fs-12 text-[var(--muted)]">{new Date(run.time).toLocaleTimeString()} · {explainTestRun(run.status)}</p>
                  {run.output && <details><summary className="cursor-pointer">Test output</summary>
                    <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all">{run.output}</pre>
                  </details>}
                </div>
              ))}
              <p className="mt-3 fs-12 text-[var(--muted)]">Disconnecting leaves a running chat alone. End the chat, or stop the helper with Ctrl+C.</p>
            </Block>
          </>
        )}
        {(error || (!session && !connecting && linkError)) && <p role="alert" className="mt-3 text-[var(--red)]">{error || linkError}</p>}
      </div>
    </Page>
  );
}
