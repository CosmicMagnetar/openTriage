// Run with Node 20+ in a trusted project. Optional arguments replace npm test.
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { basename } from 'node:path';

const origin = '__WORKSHOP_ORIGIN__';
const token = randomBytes(24).toString('hex');
const test = process.argv.length > 2 ? process.argv.slice(2) : ['npm', 'test'];
const state = { project: basename(process.cwd()), test: test.join(' '), runs: [] };
const host = '127.0.0.1';
let busy = false;

async function run(entry, prompt) {
  busy = true;
  const testing = entry.kind === 'test';
  const [command, ...args] = testing ? test : ['claude', prompt];
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    console.log(process.cwd(), testing ? test : ['claude', prompt]);
    const answer = await terminal.question('Type yes to start: ', { signal: AbortSignal.timeout(60000) });
    terminal.close();
    if (answer !== 'yes') {
      entry.status = 'Declined';
      return;
    }
    entry.status = 'Running';
    const child = spawn(command, args, { stdio: testing ? ['ignore', 'pipe', 'pipe'] : 'inherit' });
    if (testing) {
      for (const stream of [child.stdout, child.stderr]) {
        stream.on('data', chunk => {
          process.stdout.write(chunk);
          entry.output = (entry.output + chunk).slice(-12000);
        });
      }
    }
    const code = await new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('close', resolve);
    });
    entry.status = code === 0 ? (testing ? 'Passed' : 'Session ended') : code === null ? 'Stopped' : 'Failed · exit ' + code;
  } catch (error) {
    entry.status = error.name === 'AbortError' ? 'Approval expired' : 'Could not start · ' + error.code;
  } finally {
    terminal.close();
    busy = false;
  }
}

const server = createServer(async (req, res) => {
  const reply = code => {
    res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(code === 200 ? JSON.stringify({ ...state, busy }) : '{}');
  };
  if (req.headers.host !== host + ':' + server.address().port || req.headers.origin !== origin || req.url !== '/') return reply(403);
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
  if (req.method === 'OPTIONS') return reply(204);
  if (req.headers.authorization !== 'Bearer ' + token) return reply(403);
  if (req.method === 'GET') return reply(200);
  if (req.method !== 'POST') return reply(405);
  try {
    let body = '';
    req.setEncoding('utf8');
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 24000) return reply(413);
    }
    const { kind, prompt } = JSON.parse(body);
    if (!['test', 'claude'].includes(kind) || typeof prompt !== 'string' ||
        prompt.length > 6000 || /[\x00-\x09\x0b-\x1f\x7f-\x9f]/.test(prompt) ||
        (kind === 'claude' && !prompt.startsWith('OpenTriage task: '))) return reply(400);
    if (busy) return reply(409);
    const entry = { kind, time: Date.now(), title: kind === 'test' ? state.test : prompt.split('\n')[0], status: 'Awaiting terminal approval', output: '' };
    state.runs.unshift(entry);
    state.runs.length = Math.min(state.runs.length, 8);
    void run(entry, prompt);
    reply(200);
  } catch {
    reply(400);
  }
});
server.listen(0, host, () => {
  console.log('Pair at', origin, 'only. Approved test output is shared with that page.');
  console.log('Pairing code:', server.address().port + '-' + token);
});
