/**
 * AI with your own key: the Settings block to add it. The reports that use it
 * are in DeepAnalysis.jsx. Everything else in OpenTriage works without AI.
 */
import { useState } from 'react';
import { toast } from 'sonner';
import { keys, workApi } from '../../services/workApi';
import { invalidate, useQuery } from '../../lib/query';
import { Button, ExtLink, Input, Tag } from './ui';

// Defaults and rules live in backend-ts/src/lib/ai/byok.ts. `model` is the default; without one the user must name it.
export const PROVIDERS = [
  { id: 'anthropic', name: 'Anthropic', model: 'claude-opus-5-5', keyUrl: 'https://platform.claude.com/settings/keys' },
  { id: 'gemini', name: 'Google Gemini', model: 'gemini-helium', keyUrl: 'https://aistudio.google.com/apikey',
    note: 'Has a free plan. On it, Google may use what you send to improve its products, so avoid private repositories.' },
  { id: 'openai', name: 'OpenAI', keyUrl: 'https://platform.openai.com/api-keys' },
  { id: 'groq', name: 'Groq', model: 'openai/gpt-oss-120b', keyUrl: 'https://console.groq.com/keys',
    note: 'The free plan is too small for full reports.' },
  { id: 'deepseek', name: 'DeepSeek', model: 'deepseek-flash', keyUrl: 'https://platform.deepseek.com/api_keys' },
  { id: 'custom', name: 'Custom address',
    note: 'For any service or router with a public HTTPS address. OpenTriage cannot reach an AI running on your own computer; use a harness in Workshop for that.' },
];

/** What to call the saved provider: a custom one is known by its address. */
export function providerName(status) {
  if (status?.provider === 'custom' && status.baseUrl) return new URL(status.baseUrl).host;
  return PROVIDERS.find((p) => p.id === status?.provider)?.name ?? status?.provider;
}

const SELECT = 'ctl px-2 rounded-md fs-13 bg-[var(--inset)] border border-[var(--line)] text-[var(--text)]';

export function useAiKey() {
  return useQuery(keys.aiKey(), () => workApi.aiKey(), { staleMs: 5 * 60_000 });
}

/** Settings → AI: paste your key; it's encrypted on the server and never shown again. */
export function AiKeySettings() {
  const q = useAiKey();
  const [provider, setProvider] = useState('anthropic');
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [format, setFormat] = useState('openai');
  const [busy, setBusy] = useState(false);
  const s = q.data;
  const chosen = PROVIDERS.find((p) => p.id === provider);
  const custom = provider === 'custom';
  const ready = apiKey.trim().length >= (custom ? 1 : 20) && (chosen.model || model.trim()) && (!custom || baseUrl.trim());
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await workApi.saveAiKey({ provider, apiKey, model: model.trim() || undefined, ...(custom ? { baseUrl: baseUrl.trim(), format } : {}) });
      setApiKey(''); invalidate('ai-key'); q.refresh(); toast.success('Key saved (encrypted)');
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };
  const remove = async () => {
    try { await workApi.deleteAiKey(); invalidate('ai-key'); q.refresh(); toast.success('Key removed'); } catch (err) { toast.error(err.message); }
  };
  return (
    <div>
      <p className="fs-12 text-[var(--muted)] mb-2">
        Optional. Powers in-depth reports on repos, issues and pull requests, and the summary on the Learning page. Fixes don't need it: Workshop uses your browser's model or your own harness. Your key is encrypted on the server, used only for your requests,
        and never shown again. You pay your provider directly; OpenTriage adds no cost.
      </p>
      {s?.set && (
        <div className="flex items-center gap-2 mb-3 fs-12-5">
          <Tag color="green">{providerName(s)}</Tag>
          <span className="mono">••••{s.last4}</span>
          {s.model && <span className="text-[var(--muted)]">· {s.model}</span>}
          <Button size="sm" variant="danger" onClick={remove}>Remove</Button>
        </div>
      )}
      {s?.unsupported && (
        <div className="flex flex-wrap items-center gap-2 mb-3 fs-12-5">
          <span>Your saved key is for a provider OpenTriage no longer supports, so it isn't used. Add a key from another provider, or remove it.</span>
          <Button size="sm" variant="danger" onClick={remove}>Remove</Button>
        </div>
      )}
      <form onSubmit={save} className="space-y-2 max-w-xl">
        <div className="flex flex-wrap gap-2">
          <select value={provider} onChange={(e) => { setProvider(e.target.value); setModel(''); setApiKey(''); }} aria-label="Provider" className={SELECT}>
            {PROVIDERS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <Input value={model} onChange={(e) => setModel(e.target.value)} placeholder={chosen.model ? `${chosen.model} (default)` : 'model name (required)'} className="w-64" aria-label="Model" />
        </div>
        {custom && (
          <div className="flex flex-wrap gap-2">
            <select value={format} onChange={(e) => setFormat(e.target.value)} aria-label="API format" className={SELECT}>
              <option value="openai">OpenAI format</option>
              <option value="anthropic">Anthropic format</option>
            </select>
            <Input type="url" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://example.com/v1" className="w-64" aria-label="API address" />
          </div>
        )}
        {(chosen.note || chosen.keyUrl) && (
          <p className="fs-12 text-[var(--muted)]">
            {chosen.note} {chosen.keyUrl && <ExtLink href={chosen.keyUrl} className="underline">Get a key from {chosen.name}</ExtLink>}
          </p>
        )}
        <Input type="password" autoComplete="off" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder={s?.set ? 'Paste a new key to replace it' : 'Paste your API key'} className="w-full" aria-label="API key" />
        <Button disabled={busy || !ready}>{s?.set ? 'Replace key' : 'Save key'}</Button>
      </form>
    </div>
  );
}
