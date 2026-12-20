// node --test scripts/check-workshop.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

test('only paired, terminal-approved runs execute and report their exit status', async t => {
  const origin = 'https://workshop.example';
  const source = await readFile(new URL('../src/components/workspace/workshop.mjs', import.meta.url), 'utf8');
  const helper = spawn(process.execPath, [
    '--input-type=module', '-e', source.replace('__WORKSHOP_ORIGIN__', origin),
    '--', 'helper.mjs', process.execPath, '-e', 'console.log("fixture result"); process.exitCode = 7',
  ]);
  t.after(() => helper.kill());
  let log = '';
  helper.stdout.on('data', chunk => { log += chunk; });
  async function until(check) {
    for (let i = 0; i < 200; i++) {
      const value = await check();
      if (value) return value;
      await delay(25);
    }
    assert.fail('Timed out waiting for helper');
  }
  const [, port, token] = await until(() => log.match(/Pairing code: (\d+)-([a-f0-9]{48})/));
  const request = (job, site = origin, secret = token) => fetch('http://127.0.0.1:' + port, {
    method: job ? 'POST' : 'GET',
    headers: { Origin: site, Authorization: 'Bearer ' + secret },
    body: JSON.stringify(job),
  });
  const job = { kind: 'test', prompt: '' };
  assert.equal((await request(job, 'https://other.example')).status, 403);
  assert.equal((await request(job, origin, 'invalid')).status, 403);
  assert.equal((await request({ ...job, kind: 'shell' })).status, 400);
  assert.equal((await request({ kind: 'claude', prompt: '--help' })).status, 400);
  const finished = () => until(async () => {
    const state = await (await request()).json();
    return !state.busy && state.runs[0];
  });
  assert.equal((await request(job)).status, 200);
  assert.equal((await request(job)).status, 409);
  helper.stdin.write('no\n');
  assert.equal((await finished()).status, 'Declined');
  assert.equal((await request(job)).status, 200);
  helper.stdin.write('yes\n');
  const result = await finished();
  assert.equal(result.status, 'Failed · exit 7');
  assert.match(result.output, /fixture result/);
});
