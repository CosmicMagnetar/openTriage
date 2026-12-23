/** @jest-environment node */
/** Learning routes: whose data is used, and what happens without notes or an AI key. */
import { NextRequest } from 'next/server';

const user = { id: 'id-ada', username: 'Ada', githubAccessToken: 't' };
jest.mock('@/db', () => ({ db: {} }));
jest.mock('@/lib/auth', () => ({ requireAuth: jest.fn(async () => ({ user })) }));
jest.mock('@/lib/github/octokit', () => ({ createGitHubClient: () => ({}) }));
jest.mock('@/lib/github/services', () => ({ MINUTE: 60_000, cached: jest.fn((_k: string, _t: number, fn: () => unknown) => fn()) }));
jest.mock('@/lib/learning/fetch', () => ({ fetchLearningPrs: jest.fn(async () => []) }));
jest.mock('@/lib/learning/store', () => ({ getNotes: jest.fn(async () => []), saveNote: jest.fn(async (_u: string, n: unknown) => n) }));
jest.mock('@/lib/ai/byok', () => ({ loadKey: jest.fn(async () => null) }));
jest.mock('@/lib/ai/callModel', () => ({ AiError: class extends Error {}, callModel: jest.fn() }));

import { GET } from '@/app/api/learning/route';
import { PUT } from '@/app/api/learning/note/route';
import { POST } from '@/app/api/learning/summary/route';
import { callModel } from '@/lib/ai/callModel';
import { loadKey } from '@/lib/ai/byok';
import { cached } from '@/lib/github/services';
import { getNotes, saveNote } from '@/lib/learning/store';

const req = (method: string, body?: unknown) => new NextRequest('http://localhost/api/learning', { method, ...(body ? { body: JSON.stringify(body) } : {}) });
const note = { repo: 'o/r', number: 1, learned: 'x', different: '', themes: {} };

it("reads only the signed-in person's notes, with their login in the cache key", async () => {
    expect((await GET(req('GET')))!.status).toBe(200);
    expect(getNotes).toHaveBeenCalledWith('id-ada');
    expect((cached as jest.Mock).mock.calls[0][0]).toBe('learning:ada');
});
it('answers 503 when notes cannot be read, never an empty record', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    (getNotes as jest.Mock).mockRejectedValueOnce(new Error('down'));
    expect((await GET(req('GET')))!.status).toBe(503);
});
it('saves under the signed-in person, whatever the body says', async () => {
    expect((await PUT(req('PUT', { ...note, userId: 'id-bob' }))).status).toBe(200);
    expect(saveNote).toHaveBeenCalledWith('id-ada', note);
    expect((await PUT(req('PUT', { ...note, repo: 'bad' }))).status).toBe(400);
});
it('needs your own key, and a pull request from your own record', async () => {
    expect((await POST(req('POST', { repo: 'o/r', number: 1 })))!.status).toBe(412);
    (loadKey as jest.Mock).mockResolvedValueOnce({ provider: 'anthropic', model: null, apiKey: 'k' });
    expect((await POST(req('POST', { repo: 'someone/else', number: 1 })))!.status).toBe(404);
    expect(callModel).not.toHaveBeenCalled();
});
