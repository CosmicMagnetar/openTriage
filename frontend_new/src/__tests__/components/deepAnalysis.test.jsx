import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import DeepAnalysis, { runAnalysis } from '../../components/workspace/DeepAnalysis';
import { workApi } from '../../services/workApi';
import { invalidate } from '../../lib/query';
import { checklist, saveChecks } from '../../lib/reportViews';

vi.mock('../../services/workApi', async (load) => ({ ...(await load()), workApi: { analysis: vi.fn(), aiKey: vi.fn(), askReport: vi.fn() } }));

const evidence = [{ path: 'src/pay.ts', start: 9, end: 9, quote: 'charge(user);', url: 'https://github.com/me/app/blob/abc/src/pay.ts#L9', inDiff: true }];
const result = {
  kind: 'pr', number: 7, repo: 'me/app', sha: 'abcdef1234', model: 'm', provider: 'gemini',
  coverage: { files: [{ path: 'src/pay.ts', clipped: false }], readable: 30, total: 50, partial: false },
  report: {
    summary: 'Adds refunds.', sections: [{ title: 'What could break', points: [{ text: 'Callers of charge', evidence }] }],
    findings: [{ title: 'Charges twice', detail: 'It calls charge again.', fix: 'Call refund.', severity: 'high', confidence: 'medium', category: 'bug', evidence }],
    steps: [], tests: ['Refund once'], questions: [], dropped: 2,
  },
};
const now = async () => {};

beforeEach(() => { workApi.analysis.mockReset(); workApi.aiKey.mockReset(); workApi.askReport.mockReset(); invalidate('ai-key'); });

it('keeps checking without starting a second run', async () => {
  workApi.analysis.mockResolvedValueOnce({ working: true }).mockRejectedValueOnce(Object.assign(new Error("Can't reach OpenTriage"), { offline: true })).mockResolvedValueOnce({ working: true }).mockResolvedValueOnce(result);
  expect(await runAnalysis({ repo: 'me/app', kind: 'repo', fresh: true }, undefined, now)).toBe(result);
  const calls = workApi.analysis.mock.calls.map((c) => c[0]);
  expect(calls[0].check).toBeUndefined();
  expect(calls.slice(1).every((c) => c.check === true && !c.fresh)).toBe(true);
});

it('shows each stage and tells the server which one it has', async () => {
  workApi.analysis.mockResolvedValueOnce({ working: true, stage: 'choosing' }).mockResolvedValueOnce({ working: true, stage: 'writing' }).mockResolvedValueOnce(result);
  const stages = [];
  await runAnalysis({ kind: 'repo' }, undefined, now, (s) => stages.push(s));
  expect(stages).toEqual(['choosing', 'writing']);
  expect(workApi.analysis.mock.calls.map((c) => c[0].seen)).toEqual(['', 'choosing', 'writing']);
});

it('offers a quick report first and the full one after it', async () => {
  workApi.aiKey.mockResolvedValue({ set: true, provider: 'gemini' });
  workApi.analysis.mockResolvedValueOnce({ ...result, quick: true }).mockResolvedValueOnce(result);
  render(<MemoryRouter><DeepAnalysis owner="me" repo="app" kind="pr" number={7} /></MemoryRouter>);
  fireEvent.click(await screen.findByText('Quick report'));
  expect(await screen.findByText(/Quick report from a small part of the code/)).toBeVisible();
  expect(workApi.analysis.mock.calls[0][0]).toMatchObject({ quick: true, fresh: false });
  fireEvent.click(screen.getByText('Run the full report'));
  await vi.waitFor(() => expect(screen.queryByText('Run the full report')).toBeNull());
  expect(workApi.analysis.mock.calls[1][0]).toMatchObject({ quick: false, fresh: false });
});

it('stops on an answer that is an error', async () => {
  workApi.analysis.mockResolvedValueOnce({ working: true }).mockRejectedValueOnce(new Error('That run was lost. Start it again.'));
  await expect(runAnalysis({ kind: 'repo' }, undefined, now)).rejects.toThrow('lost');
  expect(workApi.analysis).toHaveBeenCalledTimes(2);
});

it('shows findings with links to exact lines, coverage and removed claims', async () => {
  workApi.aiKey.mockResolvedValue({ set: true, provider: 'gemini' });
  workApi.analysis.mockResolvedValue(result);
  render(<MemoryRouter><DeepAnalysis owner="me" repo="app" kind="pr" number={7} /></MemoryRouter>);
  fireEvent.click(await screen.findByText(/Review this pull request/));
  expect(await screen.findByText('Charges twice')).toBeVisible();
  expect(screen.getAllByText(/src\/pay.ts:9/)[0].closest('a')).toHaveAttribute('href', evidence[0].url);
  expect(screen.getByText(/Read 1 of 30 source files at abcdef1 · 2 claims removed/)).toBeInTheDocument();
  expect(screen.getByText('Copy as comment')).toBeVisible();
});

it('works without a key by handing the task to the harness', async () => {
  workApi.aiKey.mockResolvedValue({ set: false });
  const Task = () => <p>{useLocation().state.task}</p>;
  render(<MemoryRouter><Routes><Route path="/" element={<DeepAnalysis owner="me" repo="app" kind="issue" number={3} />} /><Route path="/dashboard/workshop" element={<Task />} /></Routes></MemoryRouter>);
  await screen.findByText(/add your own AI key/);
  expect(screen.queryByText(/Plan this issue/)).toBeNull();
  fireEvent.click(screen.getByText('Analyse with my harness'));
  expect(screen.getByText(/issues\/3.*Do not change any files yet/)).toBeVisible();
  expect(workApi.analysis).not.toHaveBeenCalled();
});

const full = {
  ...result, kind: 'issue', number: 3, version: 'v1', generatedAt: '2026-12-25T00:00:00Z',
  report: {
    ...result.report, findings: Array.from({ length: 5 }, (_, i) => ({ ...result.report.findings[0], title: `Risk ${i}` })),
    steps: [{ text: 'Guard the empty case', path: 'src/pay.ts', isNew: false }, { text: 'Then refund', path: null, isNew: false }], questions: ['Which currency?'],
  },
};
const Task = () => <p>{useLocation().state.task}</p>;
async function openReport(data = full) {
  workApi.aiKey.mockResolvedValue({ set: true, provider: 'gemini' });
  workApi.analysis.mockResolvedValue(data);
  render(<MemoryRouter><Routes><Route path="/" element={<DeepAnalysis owner="me" repo="app" kind={data.kind} number={data.number} />} /><Route path="/dashboard/workshop" element={<Task />} /></Routes></MemoryRouter>);
  fireEvent.click(await screen.findByText('Quick report'));
  await screen.findByText('Ask about this report');
}

it('opens on a short summary, with the rest one click away', async () => {
  await openReport();
  expect(screen.getByText('Risk 2')).toBeVisible();
  expect(screen.queryByText('Risk 3')).toBeNull();
  expect(screen.getByText('Guard the empty case')).toBeVisible();
  expect(screen.queryByText('Which currency?')).toBeNull();
  fireEvent.click(screen.getByText('Read the full report'));
  expect(screen.getByText('Risk 4')).toBeVisible();
  expect(screen.getByText('Which currency?')).toBeVisible();
});

it('keeps checklist ticks in this browser without the report text', async () => {
  const store = {};
  localStorage.getItem.mockImplementation((k) => store[k] ?? null);
  localStorage.setItem.mockImplementation((k, v) => { store[k] = v; });
  await openReport();
  fireEvent.click(screen.getByText('Checklist'));
  expect(screen.getByText(/^0 of 8 done/)).toBeVisible();
  fireEvent.click(screen.getByLabelText(/Guard the empty case/));
  expect(screen.getByText(/^1 of 8 done/)).toBeVisible();
  expect(store['ot:report-checks']).not.toContain('Guard');
  fireEvent.click(screen.getByText('Summary'));
  fireEvent.click(screen.getByText('Checklist'));
  expect(screen.getByLabelText(/Guard the empty case/)).toBeChecked();
  for (let i = 0; i < 30; i++) saveChecks({ ...full, number: i }, ['s0']);
  expect(JSON.parse(store['ot:report-checks'])).toHaveLength(20);
  expect(checklist({ steps: [], findings: [], tests: [] })).toEqual([]);
});

it('asks about the exact report, and sends the last answers so a quiz can go on', async () => {
  await openReport();
  workApi.askReport.mockResolvedValueOnce({ points: [], note: 'What does charge need?', dropped: 0 }).mockResolvedValueOnce({ points: [{ text: 'Right, a user', evidence }], note: '', dropped: 1 });
  fireEvent.click(screen.getByText('Quiz me on this'));
  expect(await screen.findByText('What does charge need?')).toBeVisible();
  expect(workApi.askReport.mock.calls[0][0]).toMatchObject({ repo: 'me/app', kind: 'issue', number: 3, sha: 'abcdef1234', version: 'v1', history: [] });
  fireEvent.change(screen.getByLabelText('Your question'), { target: { value: 'A user' } });
  fireEvent.click(screen.getByText('Ask'));
  expect(await screen.findByText('Right, a user')).toBeVisible();
  expect(screen.getByText(/1 point removed/)).toBeVisible();
  expect(workApi.askReport.mock.calls[1][0].history).toEqual([{ question: 'Quiz me on this', answer: 'What does charge need?' }]);
});

it('keeps your question when the answer fails, and can hand it to the harness', async () => {
  await openReport();
  workApi.askReport.mockRejectedValueOnce(new Error('Your key hit its rate limit. Try again shortly.'));
  fireEvent.change(screen.getByLabelText('Your question'), { target: { value: 'Why twice?' } });
  fireEvent.click(screen.getByText('Ask'));
  expect(await screen.findByRole('alert')).toHaveTextContent('rate limit');
  expect(screen.getByLabelText('Your question')).toHaveValue('Why twice?');
  fireEvent.click(screen.getByText('Ask my harness'));
  expect(screen.getByText(/^Why twice\?.*me\/app#3.*Do not change any files/s)).toBeVisible();
});
