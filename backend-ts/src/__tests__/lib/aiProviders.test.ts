/**
 * Any AI provider: the server calls an address the user typed, so private
 * networks, redirects and swapped DNS answers must be refused, and each
 * provider must get the request shape and key it expects.
 */
jest.mock('@/db', () => ({ db: { all: jest.fn() } }));
const run = jest.fn();
jest.mock('@/lib/opportunities/remoteDb', () => ({ syncDb: () => ({ run }) }));
jest.mock('@/lib/auth', () => ({ requireAuth: jest.fn(async () => ({ user: { id: 'u-route' } })) }));
jest.mock('node:dns', () => ({ ...jest.requireActual('node:dns'), lookup: jest.fn() }));
jest.mock('@/lib/ai/safeRequest', () => {
    const real = jest.requireActual('@/lib/ai/safeRequest');
    return { ...real, postJson: jest.fn(real.postJson) };
});

import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:https';
import { lookup } from 'node:dns';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NextRequest } from 'next/server';
import { db } from '@/db';
import { PUT } from '@/app/api/me/ai-key/route';
import { keyStatus, loadKey, saveKey, validKey, type Provider, type StoredKey } from '@/lib/ai/byok';
import { badRequest, callModel, unavailable } from '@/lib/ai/callModel';
import { BlockedAddress, assertPublicHost, cleanBaseUrl, isPublicAddress, postJson } from '@/lib/ai/safeRequest';

const real = jest.requireActual('@/lib/ai/safeRequest') as typeof import('@/lib/ai/safeRequest');
const mockPost = postJson as jest.Mock;
const resolvesTo = (...ips: string[]) => (lookup as unknown as jest.Mock).mockImplementation((_h, _o, cb) =>
    cb(null, ips.map((address) => ({ address, family: address.includes(':') ? 6 : 4 }))));

beforeAll(() => { process.env.AI_KEY_SECRET ??= randomBytes(16).toString('hex'); });
beforeEach(() => { mockPost.mockReset(); run.mockReset().mockResolvedValue(undefined); (lookup as unknown as jest.Mock).mockReset(); });

describe('addresses', () => {
    it.each(['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255',
        '::1', '::', 'fe80::1', 'fd00::1', 'ff02::1', '::ffff:127.0.0.1', '::ffff:8.8.8.8', '64:ff9b::7f00:1', '2002:7f00:1::', '2001:db8::1', 'not-an-ip'])('refuses %s', (ip) => {
        expect(isPublicAddress(ip)).toBe(false);
    });
    it.each(['8.8.8.8', '172.32.0.1', '100.128.0.1', '2606:4700::1111', '2a00:1450:4001::1'])('allows %s', (ip) => {
        expect(isPublicAddress(ip)).toBe(true);
    });
    it.each(['http://example.com/v1', 'ftp://example.com', 'example.com/v1', '', 'https://user@example.com', 'https://example.com/v1?x=1', 'https://example.com/#a',
        'https://127.0.0.1/v1', 'https://2130706433/v1', 'https://0x7f.1/v1', 'https://[::1]/v1', 'https://[::ffff:10.0.0.1]/v1', `https://example.com/${'a'.repeat(300)}`])('will not save %s', (url) => {
        expect(() => cleanBaseUrl(url)).toThrow(BlockedAddress);
    });
    it('drops trailing slashes and a pasted endpoint path', () => {
        expect(cleanBaseUrl(' https://Example.com/v1/ ')).toBe('https://example.com/v1');
        expect(cleanBaseUrl('https://example.com/v1/chat/completions')).toBe('https://example.com/v1');
        expect(cleanBaseUrl('https://example.com/v1/messages')).toBe('https://example.com/v1');
        expect(cleanBaseUrl('https://example.com')).toBe('https://example.com');
    });
    it('refuses a name when any of its addresses is private', async () => {
        resolvesTo('8.8.8.8', '10.0.0.1');
        await expect(assertPublicHost('https://mixed.example')).rejects.toThrow(/private network/);
        resolvesTo('8.8.8.8');
        await expect(assertPublicHost('https://good.example')).resolves.toBeUndefined();
        (lookup as unknown as jest.Mock).mockImplementation((_h, _o, cb) => cb(new Error('ENOTFOUND')));
        await expect(assertPublicHost('https://typo.example')).rejects.toThrow(/Check the spelling/);
    });
});

describe('the connection', () => {
    let server: Server, port: number, ca: string, dir: string;
    const hits: string[] = [];
    // Stands in for a public address, so a real TLS request can be made to this machine.
    const toHere = ((_h: string, o: { all?: boolean }, cb: (...a: unknown[]) => void) => (o.all ? cb(null, [{ address: '127.0.0.1', family: 4 }]) : cb(null, '127.0.0.1', 4))) as never;

    beforeAll(async () => {
        dir = mkdtempSync(join(tmpdir(), 'ot-tls-'));
        const [k, c] = [join(dir, 'k.pem'), join(dir, 'c.pem')];
        execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=ai.example', '-addext', 'subjectAltName=DNS:ai.example', '-keyout', k, '-out', c], { stdio: 'ignore' });
        ca = readFileSync(c, 'utf8');
        server = createServer({ key: readFileSync(k), cert: ca }, (req, res) => {
            hits.push(req.url!);
            if (req.url === '/moved') return void res.writeHead(307, { Location: '/ok' }).end();
            if (req.url === '/huge') { res.on('error', () => {}); return void res.end(Buffer.alloc(6 * 1024 * 1024)); }
            if (req.url === '/slow') return;
            let body = '';
            req.on('data', (d) => { body += d; }).on('end', () => res.end(JSON.stringify({ got: JSON.parse(body), key: req.headers['x-api-key'] })));
        });
        await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
        port = (server.address() as AddressInfo).port;
    });
    afterAll(async () => {
        server.closeAllConnections();
        await new Promise((done) => server.close(done));
        rmSync(dir, { recursive: true, force: true });
    });
    const send = (path: string, options = {}) => real.postJson(`https://ai.example:${port}${path}`, { 'x-api-key': 'k' }, { a: 'é' }, { timeoutMs: 5000, lookup: toHere, ca, ...options });

    it('posts JSON and returns the answer', async () => {
        const res = await send('/ok');
        expect(res.status).toBe(200);
        expect(JSON.parse(res.text)).toEqual({ got: { a: 'é' }, key: 'k' });
    });
    it('checks DNS again when it connects', async () => {
        resolvesTo('127.0.0.1');
        hits.length = 0;
        await expect(send('/ok', { lookup: undefined })).rejects.toThrow(/private network/);
        expect(hits).toEqual([]);
    });
    it('does not follow redirects', async () => {
        hits.length = 0;
        await expect(send('/moved')).rejects.toThrow(/redirects/);
        expect(hits).toEqual(['/moved']);
    });
    it('stops at the size and time limits', async () => {
        await expect(send('/huge')).rejects.toThrow('Answer too large');
        await expect(send('/slow', { timeoutMs: 200 })).rejects.toThrow();
    });
    it('needs a trusted certificate', async () => {
        await expect(send('/ok', { ca: undefined })).rejects.toThrow(/self.signed/);
    });
});

describe('requests per provider', () => {
    const input = { system: 's', prompt: 'p', maxTokens: 100 };
    const chat = (content: unknown, finish_reason = 'stop') => ({ status: 200, text: JSON.stringify({ choices: [{ message: { content }, finish_reason }] }) });
    const key = (provider: Provider, more: Partial<StoredKey> = {}): StoredKey => ({ provider, model: null, apiKey: 'the-key', ...more });

    it.each([
        ['gemini', 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', 'max_tokens', 'gemini-helium'],
        ['groq', 'https://api.groq.com/openai/v1/chat/completions', 'max_completion_tokens', 'openai/gpt-oss-120b'],
        ['deepseek', 'https://api.deepseek.com/chat/completions', 'max_tokens', 'deepseek-flash'],
    ] as const)('%s', async (provider, url, limit, model) => {
        mockPost.mockResolvedValue(chat('hi'));
        await expect(callModel(key(provider), input)).resolves.toEqual({ text: 'hi', model });
        expect(mockPost).toHaveBeenCalledWith(url, { Authorization: 'Bearer the-key' }, expect.objectContaining({ model, [limit]: 100 }), expect.anything());
    });
    it('asks for low effort only where every model accepts it', async () => {
        mockPost.mockResolvedValue(chat('hi'));
        for (const p of ['gemini', 'groq', 'deepseek'] as const) await callModel(key(p), { ...input, effort: 'low' });
        expect(mockPost.mock.calls.map((c) => c[2].reasoning_effort)).toEqual(['low', undefined, undefined]);
    });
    it('custom address, OpenAI format', async () => {
        mockPost.mockResolvedValue(chat('hi'));
        await callModel(key('custom', { model: 'm', baseUrl: 'https://ai.example/v1', format: 'openai' }), input);
        expect(mockPost.mock.calls[0][0]).toBe('https://ai.example/v1/chat/completions');
    });
    it.each(['https://ai.example/anthropic', 'https://ai.example/anthropic/v1'])('custom address, Anthropic format: %s', async (baseUrl) => {
        mockPost.mockResolvedValue({ status: 200, text: JSON.stringify({ content: [{ type: 'thinking' }, { type: 'text', text: 'hi' }], stop_reason: 'end_turn' }) });
        await expect(callModel(key('custom', { model: 'm', baseUrl, format: 'anthropic' }), input)).resolves.toEqual({ text: 'hi', model: 'm' });
        expect(mockPost.mock.calls[0].slice(0, 2)).toEqual(['https://ai.example/anthropic/v1/messages', { 'x-api-key': 'the-key', 'anthropic-version': '2023-06-01' }]);
    });
    it.each([[401, 400], [403, 400], [400, 400], [404, 400], [402, 402], [413, 413], [429, 429], [500, 502]])('provider %i becomes %i and never repeats its text', async (from, to) => {
        mockPost.mockResolvedValue({ status: from, text: 'internal page contents' });
        const err = await callModel(key('groq'), input).catch((e) => e);
        expect(err.status).toBe(to);
        expect(err.message).not.toContain('internal');
    });
    it('rejects unusable answers', async () => {
        for (const text of ['<html>', 'null', '{}', '{"choices":[{"message":{"content":[1]}}]}']) {
            mockPost.mockResolvedValue({ status: 200, text });
            await expect(callModel(key('gemini'), input)).rejects.toMatchObject({ status: 502 });
        }
        mockPost.mockResolvedValue(chat('half', 'length'));
        await expect(callModel(key('gemini'), input)).rejects.toThrow(/cut off/);
    });
    it('needs a model where there is no default', async () => {
        await expect(callModel(key('openai'), input)).rejects.toThrow(/Pick a model/);
        expect(mockPost).not.toHaveBeenCalled();
    });
});

describe('saving a key', () => {
    const put = async (body: object) => {
        const res = await PUT({ json: async () => body } as unknown as NextRequest);
        return { status: res.status, body: await res.json() };
    };
    const custom = { provider: 'custom', apiKey: 'short', model: 'm', baseUrl: 'https://ai.example/v1/', format: 'openai' };

    it('checks key shapes', () => {
        const long = 'x'.repeat(30);
        expect(validKey('groq', 'gsk_' + long)).toBe(true);
        expect(validKey('groq', 'sk-' + long)).toBe(false);
        expect(validKey('gemini', 'AIza' + long)).toBe(true);
        expect(validKey('gemini', 'sk-ant-' + long)).toBe(false);
        expect(validKey('custom', 'abc')).toBe(true);
        expect(validKey('custom', '')).toBe(false);
        expect(validKey('custom', 'a\nb')).toBe(false);
    });
    it('keeps the address and format, and hides all of a short key', async () => {
        resolvesTo('8.8.8.8');
        const saved = await put(custom);
        expect(saved).toEqual({ status: 200, body: { set: true, provider: 'custom', model: 'm', last4: '', baseUrl: 'https://ai.example/v1', format: 'openai' } });
        expect(await keyStatus('u-route')).toEqual(saved.body);
        expect(await loadKey('u-route')).toEqual({ provider: 'custom', model: 'm', apiKey: 'short', baseUrl: 'https://ai.example/v1', format: 'openai' });
    });
    it('refuses private addresses and missing details', async () => {
        resolvesTo('10.0.0.1');
        expect((await put(custom)).body.error).toMatch(/private network/);
        for (const body of [{ ...custom, baseUrl: undefined }, { ...custom, format: 'xml' }, { ...custom, model: '' }, { ...custom, model: 'a b' }, { ...custom, provider: 'other' }]) {
            expect((await put(body)).status).toBe(400);
        }
        expect(run).not.toHaveBeenCalled();
    });
    it('adds the new columns to an existing table, and does not mind if they are there', async () => {
        await jest.isolateModulesAsync(async () => {
            const fresh = await import('@/lib/ai/byok');
            run.mockImplementation(async (q) => { if (JSON.stringify(q).includes('ALTER')) throw Object.assign(new Error('Failed query'), { cause: new Error('duplicate column name: base_url') }); });
            await expect(fresh.saveKey('u-2', 'groq', 'gsk_' + 'x'.repeat(30), null)).resolves.toMatchObject({ set: true });
            expect(run.mock.calls.filter(([q]) => JSON.stringify(q).includes('ALTER'))).toHaveLength(2);
        });
    });
    it('reads rows saved before the new columns, and ignores unknown providers', async () => {
        await saveKey('u-old', 'openai', 'sk-' + 'x'.repeat(30), 'gpt');
        const secret = (await import('@/lib/ai/byok')).encrypt('sk-old');
        (db.all as jest.Mock).mockResolvedValueOnce([{ provider: 'openai', model: 'gpt', secret, last4: 'xxxx' }]);
        expect(await loadKey('someone')).toEqual({ provider: 'openai', model: 'gpt', apiKey: 'sk-old' });
        (db.all as jest.Mock).mockResolvedValueOnce([{ provider: 'future', model: 'm', secret, last4: 'xxxx' }]);
        expect(await loadKey('someone')).toBeNull();
    });
    it('never uses a saved key for a removed provider, and says so', async () => {
        const secret = (await import('@/lib/ai/byok')).encrypt('sk-or-old');
        (db.all as jest.Mock).mockResolvedValue([{ provider: 'openrouter', model: null, secret, last4: 'xxxx' }]);
        expect(await loadKey('someone')).toBeNull();
        expect(await keyStatus('someone')).toEqual({ set: false, provider: null, model: null, last4: null, unsupported: true });
        (db.all as jest.Mock).mockResolvedValue([]);
        expect(await keyStatus('someone')).toEqual({ set: false, provider: null, model: null, last4: null });
        expect((await put({ provider: 'openrouter', apiKey: 'sk-or-v1-' + 'x'.repeat(30) })).status).toBe(400);
    });
});

describe('AI errors in plain words', () => {
    it('says why Anthropic refused, without its raw text', () => {
        const raw = (m: string) => `400 {"type":"error","error":{"type":"invalid_request_error","message":"${m}"}}`;
        expect(badRequest(raw('Your credit balance is too low'))).toMatchObject({ status: 402, message: expect.stringContaining('out of credit') });
        expect(badRequest(raw('prompt is too long: 210000 tokens'))).toMatchObject({ status: 413, message: expect.stringContaining('too large') });
        expect(badRequest(raw('something odd')).message).not.toMatch(/something odd|\{/);
    });
    it('does not show a status number for the provider\'s own trouble', () => {
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
        expect(unavailable(529).message).not.toMatch(/\d/);
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('529'));
        warn.mockRestore();
    });
});
