import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const goals = { goals: [], foundations: [], languages: [], hoursPerWeek: null, issueSize: null };
vi.mock('../../services/workApi', async (load) => {
  const real = await load();
  return { ...real, workApi: { ...real.workApi, goals: async () => ({ goals, set: false }) } };
});

import { GoalsStrip } from '../../components/workspace/forYou';
import { DEMO_STEPS } from '../../components/landingDemo';

describe('issues before questions', () => {
  it('keeps the goals questions closed until asked for', async () => {
    render(<MemoryRouter><GoalsStrip /></MemoryRouter>);
    const open = await screen.findByText('Tune it to your goals');
    expect(screen.queryByText('Hours a week')).toBeNull();
    fireEvent.click(open);
    expect(screen.getByText('Hours a week')).toBeTruthy();
  });
});

describe('landing tour', () => {
  it('makes no measured-sounding claims', () => {
    for (const step of Object.values(DEMO_STEPS).flat()) {
      const { container, unmount } = render(step.content);
      expect(`${step.title} ${container.textContent}`).not.toMatch(/\d+\s*[%K+]|\bAI\b/);
      unmount();
    }
  });
});
