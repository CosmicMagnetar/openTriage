/** Small fixes run only on the browser's own model; everything else goes to the harness. */
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import QuickFix from '../../components/workspace/QuickFix';

const answer = 'return a+b';
const browserModel = (availability, create) => vi.stubGlobal('LanguageModel', { availability: async () => availability, create });
const ready = (prompt = async () => answer, destroy = vi.fn()) => browserModel('available', async () => ({ destroy, prompt }));

async function fill(source) {
  const local = vi.fn();
  render(<QuickFix initialTask="Fix add" onLocal={local} />);
  fireEvent.change(await screen.findByLabelText('Code snippet'), { target: { value: source } });
  fireEvent.change(screen.getByLabelText('Failing test or example'), { target: { value: '1+2=3' } });
  return local;
}

afterEach(() => vi.unstubAllGlobals());

it('fixes on the device, closes the session and clears stale results on edits', async () => {
  const destroy = vi.fn();
  ready(undefined, destroy);
  await fill('return a-b');
  fireEvent.click(screen.getByText('Fix on device'));
  expect(await screen.findByText('return a+b')).toBeVisible();
  expect(screen.getByText(/not tested/)).toBeVisible();
  expect(destroy).toHaveBeenCalledOnce();
  fireEvent.change(screen.getByLabelText('Code snippet'), { target: { value: 'new code' } });
  expect(screen.queryByText('return a+b')).toBeNull();
});

it('takes the code out of a Markdown block', async () => {
  ready(async () => 'Here is the fix:\n```js\nreturn a+b\n```\nDone.');
  await fill('return a-b');
  fireEvent.click(screen.getByText('Fix on device'));
  expect(await screen.findByText('return a+b')).toBeVisible();
});

it('sends a large snippet to the harness, with nothing lost', async () => {
  const prompt = vi.fn();
  ready(prompt);
  const source = 'a'.repeat(3001);
  const local = await fill(source);
  expect(screen.getByRole('alert')).toHaveTextContent('too large');
  expect(screen.getByText('Fix on device')).toBeDisabled();
  fireEvent.submit(screen.getByLabelText('Code snippet').form);
  expect(prompt).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Use my harness'));
  expect(local).toHaveBeenCalledWith(['Fix add', '1+2=3', source].join('\n\n'));
});

it('offers the harness when the browser model cannot finish', async () => {
  ready(async () => 'return a-b');
  const local = await fill('return a-b');
  fireEvent.click(screen.getByText('Fix on device'));
  expect(await screen.findByRole('alert')).toHaveTextContent('could not finish');
  fireEvent.click(screen.getByText('Use my harness'));
  expect(local).toHaveBeenCalledWith('Fix add\n\n1+2=3\n\nreturn a-b');
});

it('downloads a model only when asked', async () => {
  const create = vi.fn().mockResolvedValue({ destroy: vi.fn() });
  browserModel('downloadable', create);
  await fill('return a-b');
  expect(screen.queryByText('Fix on device')).toBeNull();
  expect(create).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Download browser model'));
  expect(await screen.findByText('Fix on device')).toBeEnabled();
  expect(create).toHaveBeenCalledOnce();
});

it('shows no form when the browser has no model', async () => {
  render(<QuickFix initialTask="Fix add" onLocal={vi.fn()} />);
  expect(await screen.findByText(/this browser has none available/)).toBeVisible();
  expect(screen.queryByLabelText('Code snippet')).toBeNull();
});

it.each(['available', 'downloadable', 'unavailable'])('never offers a paid model (%s)', async (state) => {
  browserModel(state, vi.fn());
  const { container } = render(<QuickFix initialTask="" onLocal={vi.fn()} />);
  await vi.waitFor(() => expect(container).not.toHaveTextContent('Checking'));
  expect(container).not.toHaveTextContent(/my key|cloud/i);
});
