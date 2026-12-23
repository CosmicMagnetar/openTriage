import { describe, expect, it } from 'vitest';
import { actionText } from '@/components/workspace/ui';

const stale = { type: 'stale_claim', waitingOn: { kind: 'user', login: 'Ada' }, waitingDays: 33.4, reason: '@Ada claimed this', suggestion: 'Ask @Ada' };

describe('actionText', () => {
  it('speaks to you when the stale claim is yours', () => {
    const t = actionText(stale, 'ada');
    expect(t.reason).toContain('33 days');
    expect(t.suggestion).not.toContain('Ask');
  });
  it('keeps the original wording for everyone else', () => {
    expect(actionText(stale, 'bob')).toEqual({ reason: stale.reason, suggestion: stale.suggestion });
    expect(actionText(stale, undefined).suggestion).toBe('Ask @Ada');
  });
});
