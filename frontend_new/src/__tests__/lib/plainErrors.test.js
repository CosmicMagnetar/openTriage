import { expect, it } from 'vitest';
import { explainEnding, explainHarness, explainRequest, explainTestRun, isFailure } from '../../lib/plainErrors';

it.each([
  ['Claude AI usage limit reached|1766700000', 'usage limit'],
  ['429 {"type":"error","error":{"type":"rate_limit_error"}}', 'usage limit'],
  ['Your credit balance is too low to access the API', 'out of credit'],
  ['prompt is too long: 210000 tokens > 200000 maximum', 'too long for the model'],
  ['API Error: 529 {"type":"overloaded_error"}', 'is busy'],
  ["The 'big' model is not supported when using this account", 'model is not available'],
  ['Invalid API key · Please run /login', 'not signed in'],
  ['Codex needs setup first. Run "codex login" in your terminal, then start again.', 'not signed in'],
  ['request failed, reason: getaddrinfo ENOTFOUND api.example.com', 'could not reach the internet'],
  ['Could not start Codex. Check that it is installed.', 'was not found'],
  ['Codex could not start a chat: It did not answer in time.', 'took too long'],
  ['Codex could not start a chat: It uses a protocol version this helper does not support.', 'do not understand each other'],
  ['Codex changed its own mode to "auto", so the chat was stopped.', 'left read-only mode'],
  ['Codex closed (exit 1).', 'stopped unexpectedly'],
  ['Internal error', 'ran into a problem'],
])('explains %s', (text, title) => {
  const e = explainHarness({ text }, 'Codex');
  expect(e.title).toContain(title);
  expect(e.next.length).toBeGreaterThan(20);
  expect(e.technical).toBe(text); // nothing is hidden
  expect(e.title + e.next).not.toMatch(/\{|ENO|exit \d|undefined/);
});

it('uses what the harness printed when the message itself says nothing', () => {
  const e = explainHarness({ text: 'Codex closed (exit 1).', detail: 'npm error code E404' }, 'Codex');
  expect(e.title).toContain('add-on for Codex');
  expect(e.technical).toBe('Codex closed (exit 1).\n\nnpm error code E404');
  // A clear message wins over older lines in the log.
  expect(explainHarness({ text: 'usage limit reached', detail: 'fetch failed' }, 'Codex').title).toContain('usage limit');
});

it('ignores debug text, which real Claude Code prints a lot of', () => {
  const detail = '{"written_at":"2026-12-25T05:45:15.422Z"}\n[idle] skip: 41672 tokens is below the minimum\nUnexpected case: {"subtype":"ui_status","timeout":30,"text":"network"}';
  expect(explainHarness({ text: 'Claude Code closed.', detail }, 'Claude Code').title).toBe('Claude Code stopped unexpectedly');
});

it('keeps the exact sign-in command', () => {
  expect(explainHarness({ text: 'Codex needs setup first. Run "codex login" in your terminal, then start again.' }, 'Codex').next).toContain('“codex login”');
});

it('does not blame sign-in for words that only look like it', () => {
  expect(explainHarness({ text: 'Could not read the author field' }, 'Codex').title).toContain('ran into a problem');
});

it('keeps normal endings calm', () => {
  for (const text of ['Chat ended.', 'The helper stopped.', 'The chat was not approved in the terminal.', 'Edit mode was not approved, so the chat did not start.']) {
    expect(isFailure({ type: 'end', text })).toBe(false);
  }
  expect(isFailure({ type: 'end', text: 'Codex closed (exit 3).' })).toBe(true);
  expect(explainEnding('max_tokens')).toContain('length limit');
  expect(explainEnding('something_new')).not.toContain('_');
});

it('explains test runs and failed requests', () => {
  expect(explainTestRun('Passed')).toBe('Passed');
  expect(explainTestRun('Failed · exit 7')).toContain('Tests failed');
  expect(explainTestRun('Could not start · ENOENT')).toContain('not found');
  expect(explainRequest(new Error('Network Error'))).toContain('internet connection');
  expect(explainRequest({ code: 'ECONNABORTED', message: 'timeout of 30000ms exceeded' })).toContain('too long');
  expect(explainRequest({ response: { status: 500 }, message: 'Request failed with status code 500' })).toContain('our side');
});
