import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import ChallengeBuilder from '../../components/workspace/ChallengeBuilder';

it('keeps the draft on GitHub and encodes contributor-supplied text', () => {
  render(<ChallengeBuilder />);
  const fill = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fill(/Challenge title/, 'Test &labels=bug');
  fill(/Rules and acceptance/, 'Run npm test');
  fill(/Deadline at/, '2099-01-01');
  for (const repo of ['owner/..', 'example.org/a/b', 'owner/repo?x']) {
    fill(/Repository/, repo);
    expect(screen.queryByText('Review on GitHub')).toBeNull();
  }
  fill(/Repository/, 'owner/repo');
  const url = new URL(screen.getByText('Review on GitHub').href);
  expect(url.origin + url.pathname).toBe('https://github.com/owner/repo/issues/new');
  expect(url.searchParams.get('title')).toBe('Test &labels=bug');
  expect(url.searchParams.has('labels')).toBe(false);
  expect(url.searchParams.get('body')).toContain('Run npm test');
  fill(/Deadline at/, '2000-01-01');
  expect(screen.queryByText('Review on GitHub')).toBeNull();
});
