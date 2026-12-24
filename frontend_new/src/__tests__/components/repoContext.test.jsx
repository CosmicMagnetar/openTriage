/** Repo context must ignore issue data that older releases saved under `context:`. */
import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { RepoContext } from '../../components/workspace/repoContext';
import { workApi } from '../../services/workApi';

it('loads the repo context when the browser still holds old issue data', async () => {
  const old = JSON.stringify({ data: { issue: {}, availability: {}, checklist: [] }, updatedAt: Date.now() });
  localStorage.getItem.mockImplementation((k) => (k.endsWith(':context:me/app') ? old : null));
  vi.spyOn(workApi, 'repoContext').mockResolvedValue({
    repo: 'me/app', defaultBranch: 'main', files: { agents: null }, audit: null, freshness: {}, skills: [], starter: null,
    map: { folders: [], commands: [] }, score: { level: 'ready', score: 90, have: [], recommendations: [] },
  });
  render(<RepoContext owner="me" repo="app" />);
  expect(await screen.findByText(/Context ready/)).toBeVisible();
});
