/**
 * Connection from the Workshop page to the local helper (workshop.mjs).
 * Browser to 127.0.0.1 only: nothing here goes through the OpenTriage server.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { explainEnding, explainNote } from './plainErrors';

export const HELPER_VERSION = 2;

/** Pairing codes live in memory only, so moving between pages keeps the chat and a reload forgets it. */
const paired = new Map();

export const validCode = (code) => /^(\d{4,5})-([a-f0-9]{48})$/.exec(code.trim());

/** The helper's link ends in "#pair=<code>". Keep the code in memory and take it out of the address bar. */
export function pairFromLink(username, hash) {
  const code = new URLSearchParams(hash.replace(/^#/, '')).get('pair');
  if (code === null) return '';
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  if (!validCode(code)) return 'That link is incomplete. Copy all of it, or paste the pairing code below.';
  paired.set(username, code.trim());
  return '';
}

async function call(code, query, job, signal) {
  const [, port, token] = validCode(code);
  const limit = AbortSignal.timeout(30_000);
  const response = await fetch(`http://127.0.0.1:${port}/${query}`, {
    method: job ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${token}` },
    body: job ? JSON.stringify(job) : undefined,
    credentials: 'omit',
    redirect: 'error',
    signal: signal ? AbortSignal.any([signal, limit]) : limit,
  });
  if (response.status === 409) throw Object.assign(new Error('Finish what is running first.'), { busy: true });
  if (response.status === 400) throw Object.assign(new Error('The helper did not accept that.'), { busy: true });
  if (!response.ok) throw new Error('unreachable');
  return response.json();
}

const UNREACHABLE = 'Could not reach the helper. Check the code, the terminal and the browser permission for local network access.';

export function useHelper(username) {
  const [code, setCode] = useState(() => paired.get(username) ?? null);
  const [session, setSession] = useState(null);
  const [events, setEvents] = useState([]);
  const [error, setError] = useState('');
  const active = useRef(null);

  const disconnect = useCallback(() => {
    paired.delete(username);
    setCode(null);
    setSession(null);
    setEvents([]);
    setError('');
  }, [username]);

  useEffect(() => {
    if (!code) return undefined;
    const stop = new AbortController();
    active.current = code;
    (async () => {
      let last = 0;
      let rev = 0;
      while (!stop.signal.aborted) {
        try {
          const data = await call(code, `?after=${last}&rev=${rev}`, null, stop.signal);
          if (stop.signal.aborted) return;
          if (data.version !== HELPER_VERSION) {
            disconnect();
            setError('This helper is from an older release. Download it again and restart it.');
            return;
          }
          paired.set(username, code);
          rev = data.rev;
          last = data.events.at(-1)?.n ?? last;
          setSession(data);
          if (data.events.length) setEvents((old) => [...old, ...data.events].slice(-5000));
          // Group fast updates, so a streamed reply doesn't redraw for every word.
          await new Promise((done) => { setTimeout(done, 80); });
        } catch {
          if (stop.signal.aborted) return;
          disconnect();
          setError(UNREACHABLE);
          return;
        }
      }
    })();
    return () => { stop.abort(); setEvents([]); };
  }, [code, username, disconnect]);

  const connect = useCallback((value) => {
    if (!validCode(value)) { setError('Paste the complete pairing code from your terminal.'); return; }
    setError('');
    setCode(value.trim());
  }, []);

  /** Ask the helper to do something. Results arrive through the event stream. */
  const act = useCallback(async (job) => {
    setError('');
    try {
      await call(active.current, '', job);
      return true;
    } catch (e) {
      setError(e.busy ? e.message : UNREACHABLE);
      return false;
    }
  }, []);

  return { session, events, error, connecting: Boolean(code && !session), connect, act, disconnect };
}

/** Turn helper events into what the chat shows. Only the newest chat is kept. */
export function transcript(events) {
  const from = events.findLastIndex((e) => e.type === 'start');
  const items = [];
  const tools = new Map();
  let plan = null;
  for (const e of from < 0 ? events : events.slice(from + 1)) {
    const last = items.at(-1);
    if (e.type === 'text' || e.type === 'thought') {
      if (last?.type === e.type) last.text += e.text;
      else items.push({ key: e.n, type: e.type, text: e.text });
    } else if (e.type === 'tool') {
      const known = tools.get(e.id);
      if (known) Object.assign(known, { title: e.title, status: e.status });
      else {
        const tool = { id: e.id, title: e.title, status: e.status };
        tools.set(e.id, tool);
        if (last?.type === 'tools') last.tools.push(tool);
        else items.push({ key: e.n, type: 'tools', tools: [tool] });
      }
    } else if (e.type === 'plan') {
      if (plan) plan.entries = e.entries;
      else items.push(plan = { key: e.n, type: 'plan', entries: e.entries });
    } else if (e.type === 'done') {
      // A refused step can end the turn. The refusal already says why, and nobody pressed Stop.
      const refused = e.reason === 'cancelled' && last?.type === 'note' && last.refused;
      if (e.reason !== 'end_turn' && !refused) items.push({ key: e.n, type: 'note', text: explainEnding(e.reason) });
    } else if (e.type === 'note') {
      const text = explainNote(e.text);
      items.push({ key: e.n, type: 'note', text, ...(text !== e.text && { refused: true }) });
    } else {
      if (e.type === 'user') { plan = null; tools.clear(); }
      items.push({ key: e.n, type: e.type, text: e.text, ...(e.detail && { detail: e.detail }) });
    }
  }
  return items;
}
