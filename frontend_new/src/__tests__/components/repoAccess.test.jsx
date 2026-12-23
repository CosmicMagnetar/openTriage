import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

const access = vi.fn();
vi.mock('../../services/workApi', () => ({ keys: { access: () => 'access' }, workApi: { access: (o) => access(o) } }));

import { YourGitHubRepos } from '../../components/workspace/repoAccess';
import { clearQueryCache } from '../../lib/query';

describe('YourGitHubRepos', () => {
  beforeEach(() => { clearQueryCache(); access.mockReset(); });

  it('says so when GitHub access fails, with a way back', async () => {
    access.mockRejectedValue(new Error('Failed to load your GitHub access'));
    render(<YourGitHubRepos />);
    expect(await screen.findByText(/Could not read your repositories/)).toBeTruthy();
    expect(screen.getByText('Retry')).toBeTruthy();
    expect(screen.getByText('Reconnect GitHub').getAttribute('href')).toMatch(/api\/auth\/github/);
  });

  it('stays quiet when there is nothing to add', async () => {
    access.mockResolvedValue({ repos: [], orgs: [], needsReconnect: false });
    const { container } = render(<YourGitHubRepos />);
    await vi.waitFor(() => expect(access).toHaveBeenCalled());
    expect(container.textContent).toBe('');
  });
});
