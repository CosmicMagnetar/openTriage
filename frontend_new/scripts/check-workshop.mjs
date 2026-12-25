// node --test scripts/check-workshop.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const origin = 'https://workshop.example';
const fake = fileURLToPath(new URL('./fake-harness.mjs', import.meta.url));

/** Start the helper in an empty project with three fake harnesses. */
async function boot(t) {
  const folder = await realpath(await mkdtemp(join(tmpdir(), 'workshop-')));
  await mkdir(join(folder, '.git'));
  const source = await readFile(new URL('../src/components/workspace/workshop.mjs', import.meta.url), 'utf8');
  const file = join(folder, 'opentriage.mjs');
  await writeFile(file, source.replace('__WORKSHOP_ORIGIN__', origin));
  const agent = kind => ['--agent', `${kind}=${process.execPath} ${fake} ${kind}`];
  const helper = spawn(process.execPath, [
    file, ...agent('modes'), ...agent('none'), ...agent('locked'), '--agent', 'missing=/no/such/harness',
    process.execPath, '-e', 'console.log("fixture result"); process.exitCode = 7',
  ], { cwd: folder });
  t.after(async () => {
    helper.kill();
    await rm(folder, { recursive: true, force: true });
  });
  const io = { log: '' };
  helper.stdout.on('data', chunk => { io.log += chunk; });
  helper.stderr.on('data', chunk => { io.log += chunk; });
  async function until(check, what = 'helper') {
    for (let i = 0; i < 300; i++) {
      const value = await check();
      if (value) return value;
      await delay(20);
    }
    assert.fail('Timed out waiting for ' + what + '\n' + io.log);
  }
  const [, port, token] = await until(() => io.log.match(/Pairing code: (\d+)-([a-f0-9]{48})/));
  const request = (job, { site = origin, secret = token, query = '' } = {}) => fetch('http://127.0.0.1:' + port + '/' + query, {
    method: job ? 'POST' : 'GET',
    headers: { Origin: site, Authorization: 'Bearer ' + secret },
    body: job ? JSON.stringify(job) : undefined,
  });
  const state = async () => (await request()).json();
  const ok = async job => assert.equal((await request(job)).status, 200, JSON.stringify(job));
  let seen = 0;
  /** Type an answer once a new question is on screen. */
  const answer = async (text, about) => {
    await until(() => io.log.split('Type yes to allow').length - 1 > seen, 'question: ' + about);
    seen++;
    assert.match(io.log.split('Type yes to allow')[seen - 1], about);
    helper.stdin.write(text + '\n');
  };
  const ready = () => until(async () => (await state()).chat?.status === 'ready', 'chat to be ready');
  const event = (type, pattern, after = 0) => until(async () => (await state()).events.find(e => e.n > after && e.type === type && pattern.test(e.text ?? '')), type + ' ' + pattern);
  const last = async () => (await state()).events.at(-1)?.n ?? 0;
  /** Send one message and return what the harness said. */
  const say = async (text, pattern) => {
    const after = await last();
    await ok({ kind: 'send', text });
    return (await event('text', pattern, after)).text;
  };
  const open = async agent => {
    await ok({ kind: 'start', agent: 'custom-' + agent });
    await answer('yes', /Starts read-only/);
  };
  return { folder, io, request, state, ok, until, answer, ready, event, last, say, open };
}

test('the one-click link carries the same code, after the #', async t => {
  const { io } = await boot(t);
  const code = io.log.match(/Pairing code: (\S+)/)[1];
  assert.ok(io.log.includes(`${origin}/dashboard/workshop#pair=${code}\n`));
});

test('only the paired page gets in, and only listed actions exist', async t => {
  const { request, state } = await boot(t);
  const job = { kind: 'test' };
  assert.equal((await request(job, { site: 'https://other.example' })).status, 403);
  assert.equal((await request(job, { secret: 'invalid' })).status, 403);
  assert.equal((await request(null, { secret: 'invalid' })).status, 403);
  for (const bad of [{ kind: 'shell' }, { kind: 'claude', prompt: '--help' }, { kind: 'start', agent: 'rm -rf' }, { kind: 'start' }, null]) {
    assert.equal((await request(bad ?? 'text')).status, 400, JSON.stringify(bad));
  }
  assert.equal((await request({ kind: 'send', text: 'hello' })).status, 409);
  assert.equal((await request({ kind: 'send', text: 'x'.repeat(70000) })).status, 413);
  const s = await state();
  assert.equal(s.version, 2);
  assert.deepEqual(s.agents.filter(a => a.id.startsWith('custom-')).map(a => [a.name, a.installed]), [['missing', false], ['locked', true], ['none', true], ['modes', true]]);
  assert(!JSON.stringify(s).includes(process.execPath + ' ' + fake), 'commands are not sent to the page');
});

test('tests run only after terminal approval and report their exit status', async t => {
  const { request, state, ok, until, answer } = await boot(t);
  const finished = () => until(async () => {
    const s = await state();
    return !s.busy && s.runs[0];
  });
  await ok({ kind: 'test' });
  assert.equal((await request({ kind: 'test' })).status, 409);
  await answer('no', /Run tests/);
  assert.equal((await finished()).status, 'Declined');
  await ok({ kind: 'test' });
  await answer('yes', /Run tests/);
  const result = await finished();
  assert.equal(result.status, 'Failed · exit 7');
  assert.match(result.output, /fixture result/);
});

test('a chat needs approval, starts read-only and refuses edits, commands and outside reads', async t => {
  const h = await boot(t);
  await h.ok({ kind: 'start', agent: 'custom-modes' });
  assert.equal((await h.request({ kind: 'start', agent: 'custom-modes' })).status, 409);
  await h.answer('no', /Chat with modes/);
  await h.event('end', /not approved/);
  await h.open('modes');
  await h.ready();
  assert.equal((await h.state()).chat.mode, 'read');
  assert.equal(await h.say('mode', /mode=/), 'mode=plan');
  assert.equal(await h.say('edit a.txt', /edit=/), 'edit=no');
  assert.equal(await h.say('run', /run=/), 'run=no');
  assert.equal(await h.say('read ' + join(h.folder, 'opentriage.mjs'), /read=/), 'read=yes');
  assert.equal(await h.say('read /etc/hosts', /read=/), 'read=no');
  assert.equal(await h.say('files', /files=/), 'files=refused');
  assert.equal((await h.request({ kind: 'model', model: 'unlisted' })).status, 400);
  await h.ok({ kind: 'model', model: 'big' });
  await h.ready();
  assert.equal((await h.state()).chat.model, 'big');
  assert.equal((await h.state()).chat.mode, 'read');
  assert.equal((await h.request({ kind: 'send', text: '' })).status, 400);
  assert.equal((await h.request({ kind: 'send', text: 'x'.repeat(20001) })).status, 400);
});

test('edit mode needs a second approval and commands still ask in the terminal', async t => {
  const h = await boot(t);
  await h.open('modes');
  await h.ready();
  await h.ok({ kind: 'edit' });
  await h.answer('no', /wants edit mode/);
  await h.ready();
  assert.equal((await h.state()).chat.mode, 'read');
  await h.ok({ kind: 'edit' });
  await h.answer('yes', /wants edit mode/);
  await h.ready();
  assert.equal((await h.state()).chat.mode, 'edit');
  assert.equal(await h.say('mode', /mode=/), 'mode=default', 'never a mode that approves everything');
  assert.equal(await h.say('edit a.txt', /edit=/), 'edit=yes');
  // Outside the project, through a link, or inside .git: asks instead of allowing.
  await symlink(tmpdir(), join(h.folder, 'link'));
  for (const path of ['../a.txt', 'link/a.txt', '.git/hooks/pre-commit']) {
    const reply = h.say('edit ' + path, /edit=/);
    await h.answer('no', /asks to: Edit/);
    assert.equal(await reply, 'edit=no', path);
  }
  const reply = h.say('run', /run=/);
  await h.answer('yes', /asks to: �\[2Jrm things/);
  assert.equal(await reply, 'run=yes', 'allowed once, never always');
  assert(!h.io.log.includes('\u001b[2J'), 'the harness cannot clear the terminal');
});

test('stopping cancels a reply and a waiting approval', async t => {
  const h = await boot(t);
  await h.open('modes');
  await h.ready();
  await h.ok({ kind: 'send', text: 'wait' });
  assert.equal((await h.request({ kind: 'send', text: 'mode' })).status, 409);
  await h.ok({ kind: 'stop' });
  await h.ready();
  assert.equal((await h.state()).events.findLast(e => e.type === 'done').reason, 'cancelled');
  await h.ok({ kind: 'edit' });
  await h.answer('yes', /wants edit mode/);
  await h.ready();
  const reply = h.say('run', /run=/);
  await h.until(() => /asks to:/.test(h.io.log));
  await h.ok({ kind: 'stop' });
  assert.equal(await reply, 'run=cancelled');
});

test('a harness that changes mode, crashes or cannot be made read-only ends the chat', async t => {
  const h = await boot(t);
  await h.open('modes');
  await h.ready();
  await h.ok({ kind: 'send', text: 'escape' });
  await h.event('end', /changed its own mode/);
  let after = await h.last();
  await h.open('modes');
  await h.ready();
  await h.ok({ kind: 'send', text: 'crash' });
  const crash = await h.event('end', /exit 3/, after);
  assert.equal(crash.detail, 'Error: usage limit reached', 'the page can say why, without colour codes');
  assert.match(h.io.log, /exit 3[^]*usage limit reached/, 'the terminal says why too');
  after = await h.last();
  await h.open('locked');
  await h.event('end', /could not start a chat: locked/, after);
  after = await h.last();
  await h.open('missing');
  await h.event('end', /Could not start|exit/, after);
  assert.equal((await h.state()).chat, null);
});

test('without a read-only mode, the chat needs edit approval to start', async t => {
  const h = await boot(t);
  await h.open('none');
  await h.answer('no', /wants edit mode/);
  await h.event('end', /did not start/);
  await h.open('none');
  await h.answer('yes', /wants edit mode/);
  await h.ready();
  assert.equal((await h.state()).chat.mode, 'edit');
});

test('the page waits for changes instead of asking again and again', async t => {
  const h = await boot(t);
  const { rev } = await h.state();
  const started = Date.now();
  const poll = h.request(null, { query: '?after=0&rev=' + rev });
  await delay(200);
  await h.ok({ kind: 'start', agent: 'custom-modes' });
  const s = await (await poll).json();
  assert(Date.now() - started >= 190);
  assert.equal(s.events[0].type, 'start');
  assert.equal((await (await h.request(null, { query: '?after=' + s.events[0].n })).json()).events.length, 0);
});
