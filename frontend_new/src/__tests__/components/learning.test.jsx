import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import LearningPage from '../../components/workspace/LearningPage';
import { workApi } from '../../services/workApi';
import { clearQueryCache } from '../../lib/query';

vi.mock('../../services/workApi', async (load) => ({ ...(await load()), workApi: { learning: vi.fn(), saveLearningNote: vi.fn(), learningSummary: vi.fn(), aiKey: vi.fn() } }));

const comment = { id: 'c1', author: 'rev', bot: false, body: 'Could you cover the empty case?', path: 'src/a.ts', url: 'https://github.com/c1', at: '2026-01-02', theme: 'tests', corrected: false };
const pr = (over = {}) => ({
  repo: 'o/r', number: 1, title: 'Fix cache', url: 'https://github.com/o/r/pull/1', state: 'merged', createdAt: '2026-01-01', endedAt: '2026-01-02',
  fileCount: 1, filesRead: 1, peopleReviewed: true, areas: [{ name: 'src/lib', files: 1, isNew: true }], asked: [comment], fromBots: [], note: null, ...over,
});
const record = (prs, trend = {}) => ({ prs, themes: { tests: 'Tests', scope: 'Size and scope', unsorted: 'Unsorted' }, trend: { ready: false, reviewed: 1, needed: 6, earlierTotal: 0, laterTotal: 1, themes: [], ...trend } });
const show = () => render(<MemoryRouter><LearningPage /></MemoryRouter>);

beforeEach(() => { clearQueryCache(); Object.values(workApi).forEach((f) => f.mockReset()); workApi.aiKey.mockResolvedValue({ set: false }); });

it('says how many reviews are missing instead of showing a trend', async () => {
  workApi.learning.mockResolvedValue(record([pr()], { themes: [{ theme: 'tests', label: 'Tests', earlier: 0, later: 1, verdict: 'not_enough' }] }));
  show();
  expect(await screen.findByText(/needs 6 pull requests reviewed by people. You have 1/)).toBeInTheDocument();
  expect(screen.queryByText('Came up less')).toBeNull();
});

it('saves a note together with earlier theme corrections', async () => {
  workApi.learning.mockResolvedValue(record([pr({ note: { learned: 'old', different: '', themes: { c1: 'scope' } } })]));
  workApi.saveLearningNote.mockResolvedValue({});
  show();
  fireEvent.click(await screen.findByText('Edit note'));
  fireEvent.change(screen.getByLabelText('What I learned'), { target: { value: 'new' } });
  fireEvent.click(screen.getByText('Save note'));
  await waitFor(() => expect(workApi.saveLearningNote).toHaveBeenCalledWith({ repo: 'o/r', number: 1, learned: 'new', different: '', themes: { c1: 'scope' } }));
  expect(await screen.findByText('Edit note')).toBeInTheDocument();
});

it('keeps your words when saving fails', async () => {
  workApi.learning.mockResolvedValue(record([pr()]));
  workApi.saveLearningNote.mockRejectedValue(new Error('down'));
  show();
  fireEvent.click(await screen.findByText('Write a note'));
  fireEvent.change(screen.getByLabelText('What I learned'), { target: { value: 'my words' } });
  fireEvent.click(screen.getByText('Save note'));
  await waitFor(() => expect(screen.getByText('Save note')).toBeEnabled());
  expect(screen.getByLabelText('What I learned')).toHaveValue('my words');
});

it('changing a theme keeps the note', async () => {
  workApi.learning.mockResolvedValue(record([pr({ note: { learned: 'keep', different: 'this', themes: {} } })]));
  workApi.saveLearningNote.mockResolvedValue({});
  show();
  fireEvent.change(await screen.findByLabelText(/Theme of @rev/), { target: { value: 'scope' } });
  await waitFor(() => expect(workApi.saveLearningNote).toHaveBeenCalledWith(expect.objectContaining({ learned: 'keep', different: 'this', themes: { c1: 'scope' } })));
});

it('shows an error, not an empty record, when loading fails', async () => {
  workApi.learning.mockRejectedValue(new Error('Could not load your notes. Try again.'));
  show();
  expect(await screen.findByText(/Could not load your notes/)).toBeInTheDocument();
  expect(screen.queryByText(/Nothing to look back on/)).toBeNull();
});
