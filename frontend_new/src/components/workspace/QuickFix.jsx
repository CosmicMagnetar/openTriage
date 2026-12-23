import { browserFix } from '../../lib/browserFix';
import { useEffect, useState } from 'react';
import { workApi } from '../../services/workApi';
import { Block, Button, Textarea } from './ui';

export default function QuickFix({ initialTask, onLocal }) {
  const [model, setModel] = useState('checking');
  const [progress, setProgress] = useState(null);
  const onDevice = model === 'available';
  useEffect(() => {
    let active = true;
    async function check() {
      try {
        const status = globalThis.LanguageModel?.availability ? await globalThis.LanguageModel.availability() : 'unavailable';
        if (active) setModel(status || 'unavailable');
      } catch {
        if (active) setModel('unavailable');
      }
    }
    check();
    return () => { active = false; };
  }, []);
  const [task, setTask] = useState(initialTask);
  const [source, setSource] = useState('');
  const [example, setExample] = useState('');
  const [fix, setFix] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const large = source.length > 3000 || source.split('\n').length > 80 || example.length > 1000 || task.length > 800;
  const change = set => e => {
    set(e.target.value);
    setFix(null);
    setError('');
    setCopied(false);
  };
  async function install() {
    setBusy(true);
    setError('');
    setProgress(0);
    try {
      const session = await globalThis.LanguageModel.create({
        monitor(m) {
          m.addEventListener('downloadprogress', e => setProgress(Math.round(e.loaded * 100)));
        },
      });
      session.destroy();
      setModel('available');
    } catch {
      setError('The browser could not prepare its model. Check storage and browser support.');
    } finally {
      setProgress(null);
      setBusy(false);
    }
  }
  async function submit(e, local) {
    e.preventDefault();
    if ((local && !onDevice) || busy || large || ![task, source, example].every(v => v.trim())) return;
    setBusy(true);
    setError('');
    setFix(null);
    setCopied(false);
    try {
      const generate = local ? browserFix : workApi.quickFix;
      setFix(await generate({ task, source, example }));
    } catch (e) {
      setError(local ? 'The browser model could not finish this fix.' : e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Block title="Quick fix">
      <form className="flex flex-col gap-3" onSubmit={e => submit(e, true)}>
        <p>One snippet and one failing case. For multiple files, setup or long tests, use a local project.</p>
        <label>What should change?
          <Textarea className="w-full" rows={2} disabled={busy} value={task} onChange={change(setTask)} placeholder="Describe the expected behavior" />
        </label>
        <label>Code snippet
          <Textarea className="w-full mono" rows={5} disabled={busy} value={source} onChange={change(setSource)} placeholder="Paste up to 80 lines and 3,000 characters" />
        </label>
        <label>Failing test or example
          <Textarea className="w-full mono" rows={2} disabled={busy} value={example} onChange={change(setExample)} placeholder="Input, actual result and expected result" />
        </label>
        <div aria-live="polite" className="fs-12 text-[var(--muted)]">
          {progress !== null ? `Preparing browser model · ${progress}%` :
            onDevice ? 'Ready on this device. Your snippet stays in this browser.' :
            model === 'checking' ? 'Checking browser model…' :
            ['downloadable', 'downloading'].includes(model) ? (
              <div className="flex flex-wrap items-center gap-2">
                <span>The built-in model needs a download that may take several GB.</span>
                <Button type="button" disabled={busy} onClick={install}>
                  {model === 'downloading' ? 'Check download' : 'Download browser model'}
                </Button>
              </div>
            ) : 'This browser has no available built-in model. Connect a local project below or choose a provider.'}
        </div>
        {large && <p role="alert">This exceeds the quick fix limit. Connect Claude Code below for a larger change.</p>}
        {error && <p role="alert">{error} You can continue locally with Claude Code.</p>}
        <div className="flex flex-wrap gap-2">
          {onDevice && <Button type="submit" variant="primary" disabled={busy || large || ![task, source, example].every(v => v.trim())}>Fix on device</Button>}
          {busy && progress === null && <span role="status">Drafting…</span>}
          <Button type="button" onClick={() => onLocal([task, example, source].filter(Boolean).join('\n\n'))}>Continue locally</Button>
        </div>
        <details>
          <summary className="cursor-pointer">Optional cloud model</summary>
          <div className="mt-2 flex flex-col gap-2">
            <p className="fs-12 text-[var(--muted)]">Cloud requests use the provider selected in <a className="underline" href="/dashboard/settings#ai" target="_blank" rel="noreferrer">Settings → AI</a> using your own key. Provider charges may apply. Leave out secrets and private code.</p>
            <Button type="button" onClick={e => submit(e, false)} disabled={busy || large || ![task, source, example].every(v => v.trim())}>Generate with my key</Button>
          </div>
        </details>
        {fix && (
          <div className="flex flex-col gap-2 break-words">
            <strong>Suggested fix · tests not run</strong>
            <p>{fix.provider} · {fix.model}</p>
            <p>{fix.reason}</p>
            <pre className="overflow-auto max-h-80 mono">{fix.code}</pre>
            <Button type="button" onClick={async () => {
              try { await navigator.clipboard.writeText(fix.code); setCopied(true); }
              catch { setError('Select the snippet to copy it manually.'); }
            }}>{copied ? 'Copied' : 'Copy corrected code'}</Button>
            <strong>Regression test</strong>
            <pre className="overflow-auto mono">{fix.test}</pre>
          </div>
        )}
      </form>
    </Block>
  );
}
