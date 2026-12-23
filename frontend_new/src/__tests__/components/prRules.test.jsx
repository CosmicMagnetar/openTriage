import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const api = vi.hoisted(() => ({ prs: vi.fn(), goals: vi.fn(), saveGoals: vi.fn(), trackedRepos: vi.fn(), comment: vi.fn(), prWorkflow: vi.fn() }));
vi.mock('../../services/workApi', async (orig) => ({ ...(await orig()), workApi: api }));

import PullRequestsPage from '../../components/workspace/PullRequestsPage';
import useAuthStore from '../../stores/authStore';
import { clearQueryCache } from '../../lib/query';

const OFF = { description: false, linkedIssue: false, testing: false, aiNote: false, newcomerLimit: null, repos: [] };
const ON = { ...OFF, linkedIssue: true, repos: ['acme/api'] };
const row = (number, over) => ({
  kind: 'pr', owner: 'acme', repo: 'api', number, title: `PR ${number}`, url: 'u', author: 'newdev', isDraft: false, labels: [],
  createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-20T00:00:00Z', checks: null, reviewDecision: null, actions: [], ruleCheck: null, ...over,
});
const check = { missing: [{ id: 'linkedIssue', label: 'linked issue' }], askedAt: null, reply: 'Please link an issue.', marker: '<!-- m -->' };
const show = () => render(<MemoryRouter><PullRequestsPage /></MemoryRouter>);

describe('PR rules on the Pull requests page', () => {
  beforeEach(() => {
    clearQueryCache();
    Object.values(api).forEach((f) => f.mockReset());
    useAuthStore.setState({ user: { username: 'boss' }, role: 'MAINTAINER' });
    api.goals.mockResolvedValue({ goals: { prRules: ON } });
    api.trackedRepos.mockResolvedValue({ repos: ['acme/api', 'acme/web'] });
    api.prs.mockResolvedValue({ rows: [row(1), row(2, { ruleCheck: check })], repos: ['acme/api'] });
  });

  it('filters to PRs that miss the rules', async () => {
    show();
    fireEvent.click(await screen.findByRole('radio', { name: /Missing details/ }));
    expect(screen.queryByText('PR 1')).toBeNull();
    expect(screen.getByText('PR 2')).toBeTruthy();
    expect(screen.getByText('missing linked issue')).toBeTruthy();
  });

  it('posts nothing until Send, then sends the edited text with the marker', async () => {
    api.comment.mockResolvedValue({ url: 'x' });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Reply' }));
    expect(api.comment).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Reply to api#2'), { target: { value: 'Hi, which issue is this for?' } });
    fireEvent.click(screen.getByRole('button', { name: /Comment on GitHub/ }));
    expect(await screen.findByText('Asked just now')).toBeTruthy();
    expect(api.comment).toHaveBeenCalledExactlyOnceWith('acme', 'api', 2, 'Hi, which issue is this for?\n\n<!-- m -->');
  });

  it('keeps the reply open when GitHub refuses it', async () => {
    api.comment.mockRejectedValue(new Error('Forbidden'));
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Reply' }));
    fireEvent.click(screen.getByRole('button', { name: /Comment on GitHub/ }));
    await waitFor(() => expect(screen.getByRole('button', { name: /Comment on GitHub/ }).disabled).toBe(false));
    expect(screen.queryByText('Asked just now')).toBeNull();
  });

  it('starts with every rule off, needs a repo, and saves only the rules', async () => {
    api.goals.mockResolvedValue({ goals: {} });
    api.saveGoals.mockResolvedValue({});
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Set rules' }));
    fireEvent.click(screen.getByRole('button', { name: 'Test evidence' }));
    const save = screen.getByRole('button', { name: 'Save rules' });
    expect(save.disabled).toBe(true);
    fireEvent.click(await screen.findByRole('button', { name: 'All' }));
    fireEvent.click(save);
    await waitFor(() => expect(api.saveGoals).toHaveBeenCalledWith({ prRules: { ...OFF, testing: true, repos: ['acme/api', 'acme/web'] } }));
  });

  it('shows the workflow file and an error for a repo that fails', async () => {
    api.prWorkflow.mockRejectedValue(new Error('You need write access to this repo'));
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Automate' }));
    expect(await screen.findByText(/You need write access/)).toBeTruthy();
  });

  it('contributors see no rules', async () => {
    useAuthStore.setState({ role: 'CONTRIBUTOR' });
    api.prs.mockResolvedValue({ mine: [row(3)] });
    show();
    expect(await screen.findByText('PR 3')).toBeTruthy();
    expect(screen.queryByText('PR rules')).toBeNull();
  });
});
