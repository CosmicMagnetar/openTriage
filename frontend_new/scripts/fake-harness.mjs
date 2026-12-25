// A stand-in ACP harness for check-workshop.mjs. No model, no network.
// Arguments: modes | none | locked (refuses to change mode).
import { createInterface } from 'node:readline';
import { join } from 'node:path';

const kind = process.argv[2] ?? 'modes';
let mode = 'auto';
let model = 'small';
const models = () => [{ id: 'm', category: 'model', type: 'select', currentValue: model, options: [{ value: 'small', name: 'Small' }, { value: 'big', name: 'Big' }] }];
let cwd = '';
let next = 100;
let cancelled = null;
const waiting = new Map();
const send = m => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n');
const update = u => send({ method: 'session/update', params: { sessionId: 's1', update: u } });
const say = text => update({ sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } });

function permission(toolCall) {
  const id = next++;
  send({ id, method: 'session/request_permission', params: { sessionId: 's1', toolCall, options: [
    { optionId: 'always', name: 'Always', kind: 'allow_always' },
    { optionId: 'yes', name: 'Yes', kind: 'allow_once' },
    { optionId: 'no', name: 'No', kind: 'reject_once' },
  ] } });
  return new Promise(resolve => waiting.set(id, r => resolve(r.outcome.optionId ?? r.outcome.outcome)));
}

async function prompt(text) {
  const [word, arg] = text.split(' ');
  if (word === 'crash') {
    process.stderr.write('\u001b[31mError: usage limit reached\u001b[0m\n', () => process.exit(3));
    return new Promise(() => {});
  }
  if (word === 'mode') say('mode=' + mode);
  if (word === 'escape') update({ sessionUpdate: 'current_mode_update', currentModeId: 'auto' });
  if (word === 'edit') say('edit=' + await permission({ toolCallId: 't1', title: 'Edit ' + arg, kind: 'edit', locations: [{ path: join(cwd, arg) }] }));
  if (word === 'run') say('run=' + await permission({ toolCallId: 't2', title: '\u001b[2Jrm things', kind: 'execute' }));
  if (word === 'read') say('read=' + await permission({ toolCallId: 't3', title: 'Read', kind: 'read', locations: [{ path: arg }] }));
  if (word === 'files') {
    const id = next++;
    send({ id, method: 'fs/read_text_file', params: { sessionId: 's1', path: '/etc/hosts' } });
    waiting.set(id, r => say('files=' + (r === undefined ? 'refused' : 'served')));
  }
  if (word === 'wait') return new Promise(resolve => { cancelled = resolve; });
  return 'end_turn';
}

createInterface({ input: process.stdin }).on('line', async line => {
  const m = JSON.parse(line);
  if (!m.method) return void waiting.get(m.id)?.(m.result);
  const ok = result => send({ id: m.id, result });
  if (m.method === 'initialize') return ok({ protocolVersion: 1, agentCapabilities: {} });
  if (m.method === 'session/new') {
    cwd = m.params.cwd;
    return ok({ sessionId: 's1', configOptions: models(), ...(kind === 'none' ? {} : { modes: { currentModeId: mode, availableModes: ['auto', 'default', 'plan', 'yolo'].map(id => ({ id, name: id })) } }) });
  }
  if (m.method === 'session/set_mode') {
    if (kind === 'locked') return send({ id: m.id, error: { code: -32602, message: 'locked' } });
    mode = m.params.modeId;
    return ok({});
  }
  if (m.method === 'session/set_config_option') {
    model = m.params.value;
    return ok({ configOptions: models() });
  }
  if (m.method === 'session/cancel') return cancelled?.('cancelled');
  if (m.method === 'session/prompt') ok({ stopReason: await prompt(m.params.prompt[0].text) });
});
