/**
 * AI with your own key: the Settings block to add it. The reports that use it
 * are in DeepAnalysis.jsx. Everything else in OpenTriage works without AI.
 */
import { useState } from 'react';
import { toast } from 'sonner';
import { keys, workApi } from '../../services/workApi';
import { invalidate, useQuery } from '../../lib/query';
import { Block, Button, Input, Tag } from './ui';

const PROVIDERS = [
  ['anthropic', 'Anthropic', 'claude-opus-5-5 (default)'],
  ['openrouter', 'OpenRouter', 'openrouter/auto (default)'],
  ['openai', 'OpenAI', 'model name (required)'],
];

export function useAiKey() {
  return useQuery(keys.aiKey(), () => workApi.aiKey(), { staleMs: 5 * 60_000 });
}

/** Settings → AI: paste your key; it's encrypted on the server and never shown again. */
export function AiKeySettings() {
  const q = useAiKey();
  const [provider, setProvider] = useState('anthropic');
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState('');
  const [busy, setBusy] = useState(false);
  const s = q.data;
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await workApi.saveAiKey(provider, apiKey, model.trim() || undefined);
      setApiKey(''); invalidate('ai-key'); q.refresh(); toast.success('Key saved (encrypted)');
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };
  const remove = async () => {
    try { await workApi.deleteAiKey(); invalidate('ai-key'); q.refresh(); toast.success('Key removed'); } catch (err) { toast.error(err.message); }
  };
  return (
    <div>
      <p className="fs-12 text-[var(--muted)] mb-2">
        Optional. Powers Quick Fix in Workshop and in-depth analysis of repos, issues and pull requests. Your key is encrypted on the server, used only for your requests,
        and never shown again. You pay your provider directly; OpenTriage adds no cost.
      </p>
      {s?.set && (
        <div className="flex items-center gap-2 mb-3 fs-12-5">
          <Tag color="green">{s.provider}</Tag>
          <span className="mono">••••{s.last4}</span>
          {s.model && <span className="text-[var(--muted)]">· {s.model}</span>}
          <Button size="sm" variant="danger" onClick={remove}>Remove</Button>
        </div>
      )}
      <form onSubmit={save} className="space-y-2 max-w-xl">
        <div className="flex flex-wrap gap-2">
          <select value={provider} onChange={(e) => setProvider(e.target.value)} aria-label="Provider"
            className="ctl px-2 rounded-md fs-13 bg-[var(--inset)] border border-[var(--line)] text-[var(--text)]">
            {PROVIDERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <Input value={model} onChange={(e) => setModel(e.target.value)} placeholder={PROVIDERS.find((p) => p[0] === provider)[2]} className="w-64" aria-label="Model" />
        </div>
        <Input type="password" autoComplete="off" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder={s?.set ? 'Paste a new key to replace it' : 'Paste your API key'} className="w-full" aria-label="API key" />
        <Button disabled={busy || apiKey.trim().length < 20}>{s?.set ? 'Replace key' : 'Save key'}</Button>
      </form>
    </div>
  );
}
