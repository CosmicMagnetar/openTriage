// Report paths only. Never include matched values in pull request logs.
import { execFileSync } from 'node:child_process';
import { readFileSync, lstatSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../../', import.meta.url));
const pattern = /sk-or-v1-[a-zA-Z0-9_-]{32,}|gh[pousr]_[a-zA-Z0-9]{30,}|github_pat_[a-zA-Z0-9_]{38,}|sk-ant-[a-zA-Z0-9_-]{32,}|GITHUB_CLIENT_SECRET\s*=\s*["']?[0-9a-fA-F]{40}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/;
assert(pattern.test('sk-or-v1-' + 'a'.repeat(64)));
assert(!pattern.test('OPENROUTER_API_KEY='));
const files = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' });
for (const path of files.split('\0').filter(Boolean)) {
    const file = root + path;
    const stat = lstatSync(file, { throwIfNoEntry: false });
    if (!stat?.isFile()) continue;
    const env = /(^|\/)\.env($|\.)/.test(path) && !/\.(example|sample|template)$/.test(path);
    const replica = /\.(db|sqlite3?)(-.+)?$/.test(path);
    if (replica && !stat.size) continue;
    const text = readFileSync(file, 'utf8');
    const legacyStub = path === 'backend/.env' && text.split('\n').every(line => !line.trim() || line.startsWith('#'));
    const publicConfig = path === 'frontend/.env' && text.split('\n').every(line =>
        !line.trim() || line.startsWith('#') || /^(VITE_BACKEND_URL|WDS_SOCKET_PORT|REACT_APP_ENABLE_VISUAL_EDITS|ENABLE_HEALTH_CHECK)=/.test(line));
    if ((env && !legacyStub && !publicConfig) || replica || pattern.test(text)) {
        console.error('Remove credentials, private configuration or database contents from', JSON.stringify(path));
        process.exitCode = 1;
    }
}
