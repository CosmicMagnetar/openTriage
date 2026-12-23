import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const deleteAccount = vi.fn();
vi.mock('../../services/workApi', async (load) => {
  const real = await load();
  return { ...real, workApi: { ...real.workApi, deleteAccount: (c) => deleteAccount(c) } };
});

import { DeleteAccount } from '../../components/workspace/SettingsPage';
import DataDeletionPage from '../../components/DataDeletionPage';
import PrivacyPage from '../../components/PrivacyPage';
import { clearDeviceData } from '../../stores/authStore';

describe('deleting an account', () => {
  beforeEach(() => { deleteAccount.mockReset(); });

  it('needs the exact username first', async () => {
    deleteAccount.mockRejectedValue(new Error('offline'));
    render(<MemoryRouter><DeleteAccount username="Ada" /></MemoryRouter>);
    const button = screen.getByRole('button', { name: 'Delete my account' });
    const input = screen.getByLabelText(/to confirm/);
    expect(button.disabled).toBe(true);
    fireEvent.change(input, { target: { value: 'bob' } });
    expect(button.disabled).toBe(true);
    fireEvent.change(input, { target: { value: ' ada ' } });
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    await vi.waitFor(() => expect(deleteAccount).toHaveBeenCalledWith('ada'));
    // A failed delete keeps you signed in, able to retry.
    await vi.waitFor(() => expect(button.disabled).toBe(false));
    expect(localStorage.removeItem).not.toHaveBeenCalled();
  });

  it('clears only our own browser storage', () => {
    const data = new Map([['token', 'x'], ['ot:prefs', '1'], ['ot_user', '1'], ['ot:q:u:today', '1'], ['opentriage_ai_settings', '1'], ['other_app', 'keep'], ['tokens', 'keep']]);
    const fake = { get length() { return data.size; }, key: (i) => [...data.keys()][i], removeItem: (k) => data.delete(k) };
    vi.stubGlobal('localStorage', fake);
    clearDeviceData();
    vi.unstubAllGlobals();
    expect([...data.keys()]).toEqual(['other_app', 'tokens']);
  });

  it('says so when GitHub access could not be removed', () => {
    render(<MemoryRouter initialEntries={['/data-deletion?done=revoke']}><DataDeletionPage /></MemoryRouter>);
    expect(screen.getByRole('status').textContent).toMatch(/could not confirm/);
  });

  it('privacy page is honest about token storage and write access', () => {
    const { container } = render(<MemoryRouter><PrivacyPage /></MemoryRouter>);
    expect(container.textContent).toMatch(/encrypted before it is stored/);
    expect(container.textContent).toMatch(/reading and writing your repositories, including private ones/);
  });
});
