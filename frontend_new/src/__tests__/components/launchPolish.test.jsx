import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import axios from 'axios';
import LandingPage from '../../components/LandingPage';
import NotFoundPage from '../../components/NotFoundPage';
import PublicProfile from '../../components/PublicProfile';
import HelpOverlay, { openHelp } from '../../components/workspace/HelpOverlay';

afterEach(() => vi.restoreAllMocks());

function openProfile(rejection) {
  // Fail at the network layer, so the shared API client is part of the test.
  vi.spyOn(axios, 'get').mockRejectedValue(rejection);
  vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: false });
  render(
    <MemoryRouter initialEntries={['/u/someone']}>
      <Routes><Route path="/u/:login" element={<PublicProfile />} /></Routes>
    </MemoryRouter>,
  );
}

describe('public profile', () => {
  it('says a private profile is private', async () => {
    openProfile(Object.assign(new Error('404'), { response: { status: 404, data: { error: 'private' } } }));
    expect(await screen.findByText('This profile is private')).toBeTruthy();
    expect(screen.queryByText(/Try again/)).toBeNull();
  });

  it('asks to try again when the server cannot be reached', async () => {
    openProfile(new Error('Network Error'));
    expect(await screen.findByText(/Try again in a minute/)).toBeTruthy();
    expect(screen.queryByText('This profile is private')).toBeNull();
  });
});

it('an unknown address says so and links home', () => {
  render(<MemoryRouter initialEntries={['/nope']}><NotFoundPage /></MemoryRouter>);
  expect(screen.getByRole('heading').textContent).toBe('Page not found');
  expect(screen.getByText(/\/nope/)).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Go to the home page' }).getAttribute('href')).toBe('/');
});

it('going home from an unknown address puts the site title back', () => {
  const root = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'root' })); // the landing page styles it
  render(
    <MemoryRouter initialEntries={['/nope']}>
      <Routes><Route path="/" element={<LandingPage />} /><Route path="*" element={<NotFoundPage />} /></Routes>
    </MemoryRouter>,
    { container: root },
  );
  expect(document.title).toMatch(/^Page not found/);
  fireEvent.click(screen.getByRole('link', { name: 'Go to the home page' }));
  expect(document.title).toMatch(/^OpenTriage/);
});

it('Help links to the issue forms', () => {
  render(<HelpOverlay workspace="contributor" />);
  act(() => openHelp());
  expect(screen.getByRole('link', { name: 'Report a problem' }).getAttribute('href')).toMatch(/\/openTriage\/issues\/new\/choose$/);
});
