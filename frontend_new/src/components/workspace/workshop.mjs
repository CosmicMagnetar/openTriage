// OpenTriage local helper. Run with Node 20+ inside a project you trust.
//
//   node opentriage.mjs                            tests use: npm test
//   node opentriage.mjs python3 -m pytest          tests use another command
//   node opentriage.mjs --agent "mine=my-cli acp"  add any harness that speaks ACP
//
// It lets one OpenTriage page chat with a coding harness on this computer, using
// the Agent Client Protocol (agentclientprotocol.com). The page can only pick a
// harness from the list below. It cannot send a command to run, and it cannot
// approve anything: approvals are typed in this terminal.
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { accessSync, constants, realpathSync, statSync } from 'node:fs';
import { basename, delimiter, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

const VERSION = 2;
const origin = '__WORKSHOP_ORIGIN__';
const host = '127.0.0.1';
const windows = process.platform === 'win32';
const root = realpathSync(process.cwd());
const token = randomBytes(24).toString('hex');

// [id, name, program that must be installed, command that starts ACP, sign-in hint]
const HARNESSES = [
  ['claude', 'Claude Code', 'claude', 'npx -y @agentclientprotocol/claude-agent-acp@0.119.2', 'claude'],
  ['codex', 'Codex', 'codex', 'npx -y @agentclientprotocol/codex-acp@2.17.0', 'codex login'],
  ['gemini', 'Gemini CLI', 'gemini', 'gemini --acp', 'gemini'],
  ['opencode', 'OpenCode', 'opencode', 'opencode acp', 'opencode auth login'],
  ['cursor', 'Cursor', 'cursor-agent', 'cursor-agent acp', 'cursor-agent login'],
  ['copilot', 'GitHub Copilot', 'copilot', 'copilot --acp', 'copilot'],
  ['goose', 'Goose', 'goose', 'goose acp', 'goose configure'],
  ['qwen', 'Qwen Code', 'qwen', 'qwen --acp', 'qwen'],
  ['cline', 'Cline', 'cline', 'cline --acp', 'cline'],
  ['droid', 'Factory Droid', 'droid', 'droid exec --output-format acp-daemon', 'droid'],
  ['kimi', 'Kimi', 'kimi', 'kimi acp', 'kimi'],
  ['kiro', 'Kiro', 'kiro-cli', 'kiro-cli acp', 'kiro-cli login'],
  ['auggie', 'Auggie', 'auggie', 'auggie --acp', 'auggie login'],
  ['amp', 'Amp', 'amp-acp', 'amp-acp', 'amp login'],
  ['junie', 'Junie', 'junie', 'junie --acp=true', 'junie'],
  ['vibe', 'Mistral Vibe', 'vibe-acp', 'vibe-acp', 'vibe'],
  ['kilo', 'Kilo Code', 'kilo', 'kilo acp', 'kilo'],
  ['grok', 'Grok', 'grok', 'grok agent stdio', 'grok'],
].map(([id, name, needs, command, login]) => ({ id, name, needs, command: command.split(' '), login }));

const test = process.argv.slice(2);
while (test[0] === '--agent') {
  const [, name, command] = /^([\w .-]{1,40})=(.+)$/.exec(test[1] ?? '') ?? [];
  if (!name) {
    console.error('Use --agent "name=command args"');
    process.exit(1);
  }
  const parts = command.trim().split(/\s+/);
  HARNESSES.unshift({ id: 'custom-' + name, name, needs: parts[0], command: parts, login: parts[0] });
  test.splice(0, 2);
}
if (!test.length) test.push('npm', 'test');

function installed(program) {
  const names = windows ? ['.exe', '.cmd', '.bat', ''].map(end => program + end) : [program];
  const folders = /[\\/]/.test(program) ? [''] : (process.env.PATH ?? '').split(delimiter);
  return folders.some(folder => names.some(name => {
    try {
      const file = folder ? join(folder, name) : resolve(name);
      accessSync(file, constants.X_OK);
      return statSync(file).isFile();
    } catch {
      return false;
    }
  }));
}

// ---------------------------------------------------------------------------
// What the page sees
// ---------------------------------------------------------------------------

const agents = HARNESSES.map(({ id, name, needs }) => ({ id, name, installed: installed(needs) }));
const runs = [];
const events = [];
const waiting = new Set();
let testing = false;
let chat = null;
let rev = 1;
let count = 0;

function changed() {
  rev++;
  for (const wake of [...waiting]) wake();
}

function emit(type, data = {}) {
  events.push({ n: ++count, type, ...data });
  if (events.length > 5000) events.splice(0, 1000);
  changed();
}

const view = after => ({
  version: VERSION, project: basename(root), test: test.join(' '), busy: testing, runs, agents, rev,
  chat: chat && { agent: chat.harness.id, name: chat.harness.name, status: chat.status, mode: chat.mode, model: chat.model, models: chat.models },
  events: events.filter(e => e.n > after),
});

// ---------------------------------------------------------------------------
// Approvals: always typed here, one at a time
// ---------------------------------------------------------------------------

const terminal = createInterface({ input: process.stdin, output: process.stdout });
const closed = new AbortController();
terminal.once('close', () => closed.abort());
let line = Promise.resolve();

/** Text from a harness or page must not be able to repaint the terminal or hide part of itself. */
const clean = text => String(text).replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f\u200b-\u200f\u202a-\u202e\u2060-\u2069]/g, '�');

/** The end of what a harness printed, without colour codes. */
const tail = log => clean(log.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '')).trim().slice(-1500);

function approve(lines, question, signal) {
  const turn = line.then(async () => {
    const stop = AbortSignal.any([closed.signal, AbortSignal.timeout(120000), ...(signal ? [signal] : [])]);
    if (stop.aborted) return false;
    console.log('\n' + lines.map(clean).join('\n'));
    try {
      return (await terminal.question(question + ' Type yes to allow: ', { signal: stop })).trim() === 'yes';
    } catch {
      console.log('\nNot approved.');
      return false;
    }
  });
  line = turn;
  return turn;
}

function start(command, options) {
  // A new process group, so stopping also stops anything the command started.
  const child = spawn(command[0], command.slice(1), { cwd: root, detached: !windows, shell: windows, ...options });
  child.stop = () => {
    if (!child.pid || child.exitCode !== null || child.signalCode) return;
    try {
      if (windows) spawn('taskkill', ['/pid', String(child.pid), '/t', '/f']);
      else process.kill(-child.pid, 'SIGTERM');
    } catch { /* already gone */ }
  };
  return child;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

let testChild = null;
async function runTests(entry) {
  testing = true;
  try {
    if (!await approve(['Run tests in ' + root, '  ' + test.join(' ')], 'Start?')) {
      entry.status = 'Declined';
      return;
    }
    entry.status = 'Running';
    changed();
    testChild = start(test, { stdio: ['ignore', 'pipe', 'pipe'] });
    for (const stream of [testChild.stdout, testChild.stderr]) {
      stream.on('data', chunk => {
        process.stdout.write(chunk);
        entry.output = (entry.output + chunk).slice(-12000);
        changed();
      });
    }
    const code = await new Promise((done, failed) => {
      testChild.once('error', failed);
      testChild.once('close', done);
    });
    entry.status = code === 0 ? 'Passed' : code === null ? 'Stopped' : 'Failed · exit ' + code;
  } catch (error) {
    entry.status = 'Could not start · ' + error.code;
  } finally {
    testing = false;
    changed();
  }
}

// ---------------------------------------------------------------------------
// Chat
// ---------------------------------------------------------------------------

const READ_ONLY = /^(plan|read-?only)$/i;
/** Modes that let edits through but still ask, best first. Never an "approve everything" mode. */
const EDIT = ['default', 'workspace-write', 'approve', 'build', 'agent', 'code'];

/** Harnesses offer modes in one of two places in the protocol. */
function modesOf(session) {
  if (session.modes?.availableModes?.length) {
    return { ids: session.modes.availableModes.map(m => m.id), method: 'session/set_mode', params: modeId => ({ modeId }) };
  }
  const option = session.configOptions?.find(o => o.category === 'mode' && o.type !== 'boolean');
  if (!option) return { ids: [] };
  const ids = option.options.flatMap(o => o.options ?? [o]).map(o => o.value);
  return { ids, method: 'session/set_config_option', params: value => ({ configId: option.id, value }) };
}

/** The models a harness lets you pick from, if it says so. */
function modelOption(options) {
  const option = options?.find(o => o.category === 'model' && o.type !== 'boolean');
  if (!option) return null;
  const list = option.options.flatMap(o => o.options ?? [o]).slice(0, 300);
  return { id: option.id, value: option.currentValue, list: list.map(o => ({ value: String(o.value), name: String(o.name ?? o.value).slice(0, 100) })) };
}

/** True when every path is inside this project (links resolved) and outside .git. */
function insideProject(locations) {
  if (!Array.isArray(locations) || !locations.length) return false;
  return locations.every(location => {
    if (typeof location?.path !== 'string') return false;
    let known = resolve(root, location.path);
    const rest = [];
    for (;;) {
      try {
        known = realpathSync(known);
        break;
      } catch {
        if (dirname(known) === known) return false;
        rest.unshift(basename(known));
        known = dirname(known);
      }
    }
    const path = relative(root, join(known, ...rest));
    const parts = path.split(sep);
    return !isAbsolute(path) && parts[0] !== '..' && !parts.some(p => p.toLowerCase() === '.git');
  });
}

class Chat {
  constructor(harness) {
    this.harness = harness;
    this.status = 'approval';
    this.mode = null;
    this.model = null;
    this.models = [];
    this.calls = new Map();
    this.tools = new Map();
    this.nextId = 1;
    this.over = new AbortController();
    this.turn = null;
    this.log = '';
  }

  set(status) {
    this.status = status;
    changed();
  }

  async open() {
    const { name, command } = this.harness;
    const allowed = await approve([
      'Chat with ' + name + ' from ' + origin,
      '  Folder:  ' + root,
      '  Command: ' + command.join(' '),
      '  Starts read-only. Your messages and the files it reads go to its model provider.',
    ], 'Start?', this.over.signal);
    if (!allowed) return this.end('The chat was not approved in the terminal.');
    this.set('starting');
    this.child = start(command, { stdio: ['pipe', 'pipe', 'pipe'] });
    this.child.once('error', () => this.end('Could not start ' + name + '. Check that it is installed.'));
    this.child.once('close', code => this.end(name + ' closed' + (code ? ' (exit ' + code + ').' : '.'), true));
    this.child.stdin.on('error', () => {});
    this.child.stderr.setEncoding('utf8').on('data', chunk => { this.log = (this.log + chunk).slice(-3000); });
    let buffer = '';
    this.child.stdout.setEncoding('utf8').on('data', chunk => {
      buffer += chunk;
      if (buffer.length > 20_000_000) return this.end(name + ' sent a message that is too large.');
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const text of lines) {
        let message;
        try { message = JSON.parse(text); } catch { continue; }
        this.receive(message);
      }
    });
    try {
      const hello = await this.call('initialize', {
        protocolVersion: 1,
        // The harness gets no file or terminal access through this helper.
        clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
        clientInfo: { name: 'opentriage', title: 'OpenTriage', version: String(VERSION) },
      }, 180000);
      if (hello.protocolVersion !== 1) throw new Error('It uses a protocol version this helper does not support.');
      const session = await this.call('session/new', { cwd: root, mcpServers: [] }, 120000);
      this.session = session.sessionId;
      this.modes = modesOf(session);
      this.readModels(session.configOptions);
      const readOnly = this.modes.ids.find(id => READ_ONLY.test(id));
      if (readOnly) {
        await this.setMode(readOnly, 'read');
      } else {
        emit('note', { text: name + ' has no read-only mode. Edit mode needs your approval in the terminal.' });
        if (!await this.allowEdits()) return this.end('Edit mode was not approved, so the chat did not start.');
      }
      this.set('ready');
    } catch (error) {
      if (this.over.signal.aborted) return;
      const signIn = error.code === -32000 || /auth|sign.?in|log.?in|provider|api key/i.test(error.message);
      this.end(signIn
        ? name + ' needs setup first. Run "' + this.harness.login + '" in your terminal, then start again.'
        : name + ' could not start a chat: ' + error.message, true);
    }
  }

  readModels(options) {
    const option = modelOption(options);
    if (!option) return;
    [this.modelId, this.model, this.models] = [option.id, option.value, option.list];
  }

  async pickModel(value) {
    this.set('starting');
    try {
      const { configOptions } = await this.call('session/set_config_option', { sessionId: this.session, configId: this.modelId, value }, 30000);
      this.model = value;
      this.readModels(configOptions);
    } catch (error) {
      emit('error', { text: 'Could not switch model: ' + error.message });
    }
    if (!this.over.signal.aborted) this.set('ready');
  }

  async setMode(id, mode) {
    // Set before asking, so the harness's own "mode changed" message is expected.
    const before = [this.modeId, this.mode];
    [this.modeId, this.mode] = [id, mode];
    try {
      await this.call(this.modes.method, { sessionId: this.session, ...this.modes.params(id) }, 30000);
    } catch (error) {
      [this.modeId, this.mode] = before;
      throw error;
    }
    changed();
  }

  async allowEdits() {
    const { name } = this.harness;
    const id = EDIT.find(mode => this.modes.ids.includes(mode));
    if (this.modes.ids.length && !id) {
      emit('error', { text: name + ' has no edit mode that still asks before risky actions.' });
      return false;
    }
    const allowed = await approve([
      name + ' wants edit mode in ' + root,
      '  It can change files in this folder without asking again.',
      '  Commands it asks about need your approval here. Its own settings decide which commands it asks about.',
    ], 'Allow edits?', this.over.signal);
    if (!allowed || this.over.signal.aborted) return false;
    if (id) await this.setMode(id, 'edit');
    else this.mode = 'edit';
    return true;
  }

  async edit() {
    this.set('approval');
    try {
      if (await this.allowEdits()) emit('note', { text: 'Edit mode is on.' });
      else emit('note', { text: 'Still read-only. Edit mode was not approved.' });
    } catch (error) {
      emit('error', { text: 'Could not switch mode: ' + error.message });
    }
    if (!this.over.signal.aborted) this.set('ready');
  }

  async send(text) {
    emit('user', { text });
    this.turn = new AbortController();
    this.set('working');
    try {
      const { stopReason } = await this.call('session/prompt', { sessionId: this.session, prompt: [{ type: 'text', text }] });
      emit('done', { reason: String(stopReason) });
    } catch (error) {
      if (!this.over.signal.aborted) emit('error', { text: error.message });
    }
    this.turn = null;
    if (!this.over.signal.aborted) this.set('ready');
  }

  stop() {
    this.turn?.abort();
    this.write({ method: 'session/cancel', params: { sessionId: this.session } });
  }

  write(message) {
    if (this.child?.stdin.writable) this.child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');
  }

  call(method, params, timeout) {
    const id = this.nextId++;
    return new Promise((done, failed) => {
      const timer = timeout && setTimeout(() => {
        this.calls.delete(id);
        failed(new Error('It did not answer in time.'));
      }, timeout);
      this.calls.set(id, { done, failed, timer });
      this.write({ id, method, params });
    });
  }

  receive(message) {
    if (this.over.signal.aborted || !message || typeof message !== 'object') return;
    if (message.method === 'session/update') return this.update(message.params);
    if (message.method === 'session/request_permission') return void this.permission(message);
    if (message.method) {
      if (message.id !== undefined) this.write({ id: message.id, error: { code: -32601, message: 'Not supported' } });
      return;
    }
    const call = this.calls.get(message.id);
    if (!call) return;
    this.calls.delete(message.id);
    clearTimeout(call.timer);
    if (message.error) call.failed(Object.assign(new Error(String(message.error.data?.message ?? message.error.message).slice(0, 300)), { code: message.error.code }));
    else call.done(message.result ?? {});
  }

  update({ sessionId, update } = {}) {
    if (!update) return;
    const kind = update.sessionUpdate;
    // Tool calls are remembered for permission checks, including those of sub-agents.
    if (kind === 'tool_call' || kind === 'tool_call_update') {
      const key = sessionId + ' ' + update.toolCallId;
      const known = Object.fromEntries(Object.entries(update).filter(([, value]) => value !== null && value !== undefined));
      const tool = { ...this.tools.get(key), ...known };
      this.tools.set(key, tool);
      if (this.tools.size > 1000) this.tools.delete(this.tools.keys().next().value);
      if (sessionId === this.session) emit('tool', { id: String(tool.toolCallId), title: String(tool.title ?? 'Working').slice(0, 300), status: String(tool.status ?? 'pending') });
      return;
    }
    if (sessionId !== this.session) return;
    const text = update.content?.type === 'text' ? String(update.content.text) : '';
    if (kind === 'agent_message_chunk' && text) return emit('text', { text });
    if (kind === 'agent_thought_chunk' && text) return emit('thought', { text });
    if (kind === 'plan' && Array.isArray(update.entries)) {
      return emit('plan', { entries: update.entries.slice(0, 50).map(e => ({ text: String(e.content).slice(0, 300), status: String(e.status) })) });
    }
    if (kind === 'config_option_update') this.readModels(update.configOptions);
    const mode = kind === 'current_mode_update' ? update.currentModeId
      : kind === 'config_option_update' ? update.configOptions?.find(o => o.category === 'mode')?.currentValue : undefined;
    if (mode !== undefined && this.modeId && mode !== this.modeId) {
      this.end(this.harness.name + ' changed its own mode to "' + mode + '", so the chat was stopped.');
    }
  }

  /** Decide one request. Read-only refuses everything but reads of this project. */
  async permission({ id, params }) {
    const { sessionId, toolCall = {}, options = [] } = params ?? {};
    const tool = { ...this.tools.get(sessionId + ' ' + toolCall.toolCallId), ...toolCall };
    const local = insideProject(tool.locations);
    const reading = ['read', 'search'].includes(tool.kind) && local;
    const title = String(tool.title ?? tool.kind ?? 'an action');
    let allow = reading;
    if (!reading && this.mode === 'edit' && tool.kind !== 'switch_mode') {
      if (['edit', 'move'].includes(tool.kind) && local) {
        allow = true;
      } else {
        const input = tool.rawInput?.command ?? tool.rawInput;
        const detail = input === undefined ? '' : typeof input === 'string' ? input : JSON.stringify(input);
        const shown = title + (detail ? '\n  ' + detail : '');
        // Too long to review properly means no.
        allow = shown.length <= 4000 && await approve([this.harness.name + ' asks to: ' + shown], 'Allow once?', AbortSignal.any([this.over.signal, ...(this.turn ? [this.turn.signal] : [])]));
      }
    }
    if (this.over.signal.aborted) return;
    if (this.turn?.signal.aborted) return this.write({ id, result: { outcome: { outcome: 'cancelled' } } });
    const option = options.find(o => o.kind === (allow ? 'allow_once' : 'reject_once')) ?? (allow ? undefined : options.find(o => o.kind === 'reject_always'));
    if (!allow || !option) emit('note', { text: 'Refused: ' + title.slice(0, 300) + (this.mode === 'read' ? ' (read-only)' : '') });
    this.write({ id, result: { outcome: option ? { outcome: 'selected', optionId: option.optionId } : { outcome: 'cancelled' } } });
  }

  /** `failed`: also show what the harness printed, here and on the paired page. */
  end(reason, failed = false) {
    if (this.over.signal.aborted) return;
    const detail = failed ? tail(this.log) : '';
    if (detail) console.error('\n' + reason + '\n' + detail);
    this.over.abort();
    this.child?.stop();
    for (const { failed, timer } of this.calls.values()) {
      clearTimeout(timer);
      failed(new Error('The chat ended.'));
    }
    this.calls.clear();
    if (chat === this) chat = null;
    emit('end', { text: reason, ...(detail && { detail }) });
  }
}

/** Returns an HTTP status. */
function act({ kind, agent, text, model }) {
  if (kind === 'test') {
    if (testing) return 409;
    const entry = { kind, time: Date.now(), title: test.join(' '), status: 'Awaiting terminal approval', output: '' };
    runs.unshift(entry);
    runs.length = Math.min(runs.length, 8);
    void runTests(entry);
    return 200;
  }
  if (kind === 'start') {
    const harness = HARNESSES.find(h => h.id === agent);
    if (!harness) return 400;
    if (chat) return 409;
    chat = new Chat(harness);
    emit('start', { name: harness.name });
    void chat.open();
    return 200;
  }
  if (!['send', 'stop', 'edit', 'model', 'end'].includes(kind)) return 400;
  if (!chat) return 409;
  if (kind === 'end') chat.end('Chat ended.');
  else if (kind === 'stop') {
    if (chat.status !== 'working') return 409;
    chat.stop();
  } else {
    if (kind === 'send' && (typeof text !== 'string' || !text.trim() || text.length > 20000)) return 400;
    if (kind === 'model' && !chat.models.some(m => m.value === model)) return 400;
    if (chat.status !== 'ready' || (kind === 'edit' && chat.mode === 'edit')) return 409;
    void (kind === 'send' ? chat.send(text) : kind === 'model' ? chat.pickModel(model) : chat.edit());
  }
  return 200;
}

// ---------------------------------------------------------------------------
// The page's side: loopback only, one origin, one random code
// ---------------------------------------------------------------------------

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://' + host);
  const number = name => Math.max(0, Number.parseInt(url.searchParams.get(name), 10) || 0);
  const reply = code => {
    if (res.writableEnded || res.destroyed) return;
    res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(code === 200 ? JSON.stringify(view(number('after'))) : '{}');
  };
  if (req.headers.host !== host + ':' + server.address().port || req.headers.origin !== origin || url.pathname !== '/') return reply(403);
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
  if (req.method === 'OPTIONS') return reply(204);
  if (req.headers.authorization !== 'Bearer ' + token) return reply(403);
  if (req.method === 'GET') {
    // Long poll: answer when something changes, or after 20 seconds.
    if (number('rev') === rev && waiting.size < 10) {
      await new Promise(done => {
        const wake = () => {
          clearTimeout(timer);
          waiting.delete(wake);
          done();
        };
        const timer = setTimeout(wake, 20000);
        waiting.add(wake);
        res.once('close', wake);
      });
    }
    return reply(200);
  }
  if (req.method !== 'POST') return reply(405);
  try {
    let body = '';
    req.setEncoding('utf8');
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 64000) return reply(413);
    }
    reply(act(JSON.parse(body)));
  } catch {
    reply(400);
  }
});

function quit() {
  chat?.end('The helper stopped.');
  testChild?.stop();
  process.exit();
}
terminal.on('SIGINT', quit);
process.on('SIGINT', quit);
process.on('SIGTERM', quit);

server.listen(0, host, () => {
  console.log('Project:', root);
  console.log('Harnesses found:', agents.filter(a => a.installed).map(a => a.name).join(', ') || 'none');
  console.log('Pair at', origin, 'only. Chat and approved test output are shared with that page.');
  const code = server.address().port + '-' + token;
  // After "#", so the browser never sends the code to a server.
  console.log('\nOpen this link in the browser where you are signed in to OpenTriage:\n' + origin + '/dashboard/workshop#pair=' + code);
  console.log('\nOr paste the code on the Workshop page. Keep both private.');
  console.log('Pairing code:', code);
});
