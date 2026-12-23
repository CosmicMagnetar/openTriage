import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import QuickFix from '../../components/workspace/QuickFix';
import { workApi } from '../../services/workApi';

vi.mock('../../services/workApi', () => ({ workApi: { quickFix: vi.fn() } }));

function fill(source) {
  const local = vi.fn();
  render(<QuickFix initialTask="Fix add" onLocal={local} />);
  fireEvent.change(screen.getByLabelText('Code snippet'), { target: { value: source } });
  fireEvent.change(screen.getByLabelText('Failing test or example'), { target: { value: '1+2=3' } });
  return local;
}

it('offers a draft without a harness and clears stale results on edits', async () => {
  workApi.quickFix.mockResolvedValueOnce({ code: 'return a+b', reason: 'Add', test: 'assert add(1,2)==3' });
  fill('return a-b');
  fireEvent.click(screen.getByText('Generate with my key'));
  expect(await screen.findByText('return a+b')).toBeVisible();
  expect(screen.getByText(/tests not run/)).toBeVisible();
  fireEvent.change(screen.getByLabelText('Code snippet'), { target: { value: 'new code' } });
  expect(screen.queryByText('return a+b')).toBeNull();
});

it('keeps long examples out of hosted inference and preserves them for local review', () => {
  const source = 'a'.repeat(3001);
  const local = fill(source);
  expect(screen.getByText('Generate with my key')).toBeDisabled();
  expect(workApi.quickFix).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Continue locally'));
  expect(local).toHaveBeenCalledWith(['Fix add', '1+2=3', source].join('\n\n'));
});

it('explains provider failure and keeps local handoff available', async () => {
  workApi.quickFix.mockRejectedValueOnce(new Error('Unavailable'));
  fill('return a-b');
  fireEvent.click(screen.getByText('Generate with my key'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Unavailable');
  expect(screen.getByText('Continue locally')).toBeEnabled();
});

it('uses an installed browser model without a hosted call and closes the session', async () => {
  const destroy = vi.fn();
  vi.stubGlobal('LanguageModel', {
    availability: async () => 'available',
    create: async () => ({ destroy, prompt: async () => JSON.stringify({ code: 'return a+b', reason: 'Add', test: 'assert add(1,2)==3' }) }),
  });
  try {
    fill('return a-b');
    fireEvent.click(await screen.findByText('Fix on device'));
    expect(await screen.findByText('return a+b')).toBeVisible();
    expect(workApi.quickFix).not.toHaveBeenCalled();
    expect(destroy).toHaveBeenCalledOnce();
  } finally {
    vi.unstubAllGlobals();
  }
});

it('prepares a downloadable model only on request and never retries in the cloud', async () => {
  const create = vi.fn().mockResolvedValueOnce({ destroy: vi.fn() }).mockRejectedValueOnce(new Error('offline'));
  vi.stubGlobal('LanguageModel', { availability: async () => 'downloadable', create });
  try {
    fill('return a-b');
    const button = await screen.findByText('Download browser model');
    expect(create).not.toHaveBeenCalled();
    fireEvent.click(button);
    fireEvent.click(await screen.findByText('Fix on device'));
    expect(await screen.findByRole('alert')).toHaveTextContent('browser model');
    expect(workApi.quickFix).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});

it('does not send a form submission to a cloud provider when unsupported', async () => {
  fill('return a-b');
  await screen.findByText(/no available built-in model/);
  fireEvent.submit(screen.getByLabelText('Code snippet').form);
  expect(workApi.quickFix).not.toHaveBeenCalled();
  expect(screen.getByText('Optional cloud model').parentElement.open).toBe(false);
});
