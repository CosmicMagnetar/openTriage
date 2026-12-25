/**
 * Chat with a coding harness on the user's own computer, through the local
 * helper. The page can ask; only the terminal can approve.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { transcript } from '../../lib/helper';
import { explainHarness, isFailure } from '../../lib/plainErrors';
import Markdown from './Markdown';
import { Block, Button, Dot, Tag, Textarea } from './ui';

const STATUS = {
  approval: 'Waiting for you: answer in the terminal',
  starting: 'Starting. The first run can take a minute',
  working: 'Working',
  ready: 'Ready',
};
const TOOL = { completed: 'green', failed: 'red', in_progress: 'blue', pending: 'gray' };
const LIMIT = 20000;

function Failure({ item, name }) {
  const { title, next, technical } = explainHarness(item, name);
  return (
    <div role="alert" className="rounded-md border border-[var(--line)] bg-[var(--panel)] px-3 py-2">
      <p className="font-medium text-[var(--red)]">{title}</p>
      <p className="mt-0.5">{next}</p>
      <details className="mt-1">
        <summary className="cursor-pointer fs-12 text-[var(--muted)]">Technical details</summary>
        <pre className="mono fs-12 mt-1 max-h-48 overflow-auto whitespace-pre-wrap [overflow-wrap:anywhere]">{technical}</pre>
      </details>
    </div>
  );
}

function Item({ item, name }) {
  const { text } = item;
  if (item.type === 'user') {
    return (
      <div className="rounded-md bg-[var(--panel)] border border-[var(--line)] px-3 py-2">
        <p className="fs-12 text-[var(--muted)] mb-0.5">You</p>
        <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{text}</p>
      </div>
    );
  }
  if (item.type === 'text') return <div className="text-[var(--text)]"><p className="fs-12 text-[var(--muted)] mb-0.5">{name}</p><Markdown>{text}</Markdown></div>;
  if (item.type === 'thought') {
    return <details><summary className="cursor-pointer fs-12 text-[var(--muted)]">Reasoning</summary><div className="mt-1 fs-12-5"><Markdown>{text}</Markdown></div></details>;
  }
  if (item.type === 'plan') {
    return (
      <ol className="list-decimal pl-5 space-y-0.5 fs-12-5">
        {item.entries.map((e, i) => <li key={i} className={e.status === 'completed' ? 'line-through text-[var(--muted)]' : ''}>{e.text}</li>)}
      </ol>
    );
  }
  if (item.type === 'tools') {
    const failed = item.tools.filter((t) => t.status === 'failed').length;
    return (
      <details>
        <summary className="cursor-pointer fs-12 text-[var(--muted)]">
          {item.tools.length} {item.tools.length === 1 ? 'action' : 'actions'}{failed ? `, ${failed} failed` : ''} · {item.tools.at(-1).title}
        </summary>
        <ul className="mt-1 space-y-0.5 fs-12">
          {item.tools.map((t) => <li key={t.id} className="flex items-baseline gap-2"><Dot color={TOOL[t.status] ?? 'gray'} title={t.status} /><span className="mono [overflow-wrap:anywhere]">{t.title}</span></li>)}
        </ul>
      </details>
    );
  }
  if (isFailure(item)) return <Failure item={item} name={name} />;
  return <p className="fs-12-5 [overflow-wrap:anywhere] text-[var(--muted)]">{text}</p>;
}

function Picker({ agents, onStart, disabled }) {
  const here = agents.filter((a) => a.installed);
  const missing = agents.filter((a) => !a.installed);
  return (
    <>
      <p className="mb-3">
        {here.length ? 'Choose a harness found on this computer. It uses its own sign-in and plan, and starts read-only after you approve it in the terminal.' : 'No supported harness was found on this computer. Install one, then restart the helper.'}
      </p>
      <div className="flex flex-wrap gap-2">
        {here.map((a) => <Button key={a.id} disabled={disabled} onClick={() => onStart(a.id)}>{a.name}</Button>)}
      </div>
      <details className="mt-3">
        <summary className="cursor-pointer fs-12-5">Use another harness</summary>
        <p className="mt-2">Any harness that supports the Agent Client Protocol works. Restart the helper with its name and start command:</p>
        <pre className="mono fs-12 my-2 p-3 bg-[var(--panel)] rounded-lg whitespace-pre-wrap break-all">node ~/Downloads/opentriage.mjs --agent "My harness=my-cli acp"</pre>
        {missing.length > 0 && <p className="text-[var(--muted)]">Built in, not installed here: {missing.map((a) => a.name).join(', ')}.</p>}
      </details>
    </>
  );
}

export default function HarnessChat({ session, events, act, task, setTask, preferences }) {
  const { chat } = session;
  const items = useMemo(() => transcript(events), [events]);
  const box = useRef(null);
  const [follow, setFollow] = useState(true);
  const [sending, setSending] = useState(false);
  // The chat is gone once it ends, but its name is still in the events.
  const name = chat?.name ?? events.findLast((e) => e.type === 'start')?.name;
  const started = items.some((i) => i.type === 'user');
  const ready = chat?.status === 'ready';

  useEffect(() => { if (follow && box.current) box.current.scrollTop = box.current.scrollHeight; }, [items, follow]);

  const send = async () => {
    const text = task.trim();
    if (!ready || sending || !text) return;
    setSending(true);
    // Personal instructions go with the first message; the harness remembers them after that.
    if (await act({ kind: 'send', text: !started && preferences.trim() ? `${text}\n\nMy preferences: ${preferences.trim()}` : text })) {
      setTask('');
      setFollow(true);
    }
    setSending(false);
  };

  return (
    <Block title={chat ? chat.name : 'Chat with your harness'} right={chat && (
      <div className="flex flex-wrap items-center gap-2">
        {chat.mode && <Tag color={chat.mode === 'read' ? 'green' : 'amber'}>{chat.mode === 'read' ? 'Read-only' : 'Can edit files'}</Tag>}
        {chat.mode === 'read' && <Button size="sm" disabled={!ready} onClick={() => act({ kind: 'edit' })}>Allow edits</Button>}
        <Button size="sm" onClick={() => act({ kind: 'end' })}>End chat</Button>
      </div>
    )}>
      {items.length > 0 && (
        <div ref={box} onScroll={(e) => { const b = e.currentTarget; setFollow(b.scrollHeight - b.scrollTop - b.clientHeight < 60); }}
          className="space-y-3 mb-3 max-h-[60vh] overflow-y-auto pr-1" role="log" aria-label="Chat" tabIndex={0}>
          {items.map((i) => <Item key={i.key} item={i} name={name ?? 'Your harness'} />)}
        </div>
      )}
      {!chat ? <Picker agents={session.agents} onStart={(agent) => act({ kind: 'start', agent })} /> : (
        <>
          <p role="status" className="flex items-center gap-2 mb-2 fs-12-5">
            <Dot color={chat.status === 'approval' ? 'amber' : chat.status === 'ready' ? 'green' : 'blue'} pulse={!ready} />
            {STATUS[chat.status]}
          </p>
          <Textarea rows={4} aria-label="Message" placeholder="Ask about the code, or paste an issue or pull request link" maxLength={LIMIT - preferences.length - 30}
            value={task} onChange={(e) => setTask(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send(); } }} />
          <div className="flex flex-wrap items-center gap-2 mt-2">
            {chat.status === 'working'
              ? <Button onClick={() => act({ kind: 'stop' })}>Stop</Button>
              : <Button variant="primary" disabled={!ready || sending || !task.trim()} onClick={send}>Send</Button>}
            {chat.models?.length > 1 && (
              <select aria-label="Model" value={chat.model ?? ''} disabled={!ready} onChange={(e) => act({ kind: 'model', model: e.target.value })}
                className="ctl px-2 max-w-[16rem] rounded-md fs-13 bg-[var(--inset)] border border-[var(--line)] text-[var(--text)]">
                {!chat.models.some((m) => m.value === chat.model) && <option value={chat.model ?? ''}>{chat.model ?? 'Default model'}</option>}
                {chat.models.map((m) => <option key={m.value} value={m.value}>{m.name}</option>)}
              </select>
            )}
          </div>
        </>
      )}
    </Block>
  );
}
