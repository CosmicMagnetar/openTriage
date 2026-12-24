import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

const { saveAiKey, aiKey, deleteAiKey } = vi.hoisted(() => ({ saveAiKey: vi.fn(), aiKey: vi.fn(), deleteAiKey: vi.fn() }));
vi.mock('../../services/workApi', async (load) => {
  const real = await load();
  return { ...real, workApi: { ...real.workApi, saveAiKey, aiKey, deleteAiKey } };
});

import { invalidate } from '../../lib/query';
import { AiKeySettings, PROVIDERS, providerName } from '../../components/workspace/aiAnalysis';

const set = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const button = () => screen.getByRole('button', { name: /key$/ });

beforeEach(() => {
  saveAiKey.mockReset().mockResolvedValue({});
  aiKey.mockReset().mockResolvedValue({ set: false });
  deleteAiKey.mockReset().mockResolvedValue({});
  invalidate('ai-key');
});

it('every preset links to its own key page', () => {
  render(<AiKeySettings />);
  for (const p of PROVIDERS.filter((x) => x.id !== 'custom')) {
    set('Provider', p.id);
    expect(screen.getByRole('link', { name: `Get a key from ${p.name}` }).getAttribute('href')).toBe(p.keyUrl);
    expect(p.keyUrl).toMatch(/^https:/);
  }
});

it('changing provider clears a key typed for another one', () => {
  render(<AiKeySettings />);
  set('API key', 'x'.repeat(30));
  set('Provider', 'groq');
  expect(screen.getByLabelText('API key').value).toBe('');
});

it('custom needs an address, model and key, and sends them', async () => {
  render(<AiKeySettings />);
  expect(screen.queryByLabelText('API address')).toBeNull();
  set('Provider', 'custom');
  set('API key', 'short');
  set('Model', 'my-model');
  expect(button().disabled).toBe(true);
  set('API address', 'https://ai.example/v1');
  set('API format', 'anthropic');
  expect(button().disabled).toBe(false);
  fireEvent.click(button());
  await vi.waitFor(() => expect(saveAiKey).toHaveBeenCalledWith({ provider: 'custom', apiKey: 'short', model: 'my-model', baseUrl: 'https://ai.example/v1', format: 'anthropic' }));
});

it('presets send no address', async () => {
  render(<AiKeySettings />);
  set('Provider', 'gemini');
  set('API key', 'x'.repeat(30));
  fireEvent.click(button());
  await vi.waitFor(() => expect(saveAiKey).toHaveBeenCalledWith({ provider: 'gemini', apiKey: 'x'.repeat(30), model: undefined }));
});

it('explains a saved key for a removed provider and lets you remove it', async () => {
  aiKey.mockResolvedValue({ set: false, provider: null, unsupported: true });
  render(<AiKeySettings />);
  expect(await screen.findByText(/no longer supports, so it isn't used/)).toBeVisible();
  expect(button()).toHaveTextContent('Save key');
  fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
  await vi.waitFor(() => expect(deleteAiKey).toHaveBeenCalled());
});

it('names the saved provider', () => {
  expect(providerName({ provider: 'groq' })).toBe('Groq');
  expect(providerName({ provider: 'custom', baseUrl: 'https://ai.example/v1' })).toBe('ai.example');
});
