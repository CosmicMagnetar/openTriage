import { renderHook, act, waitFor } from '@testing-library/react';
import { setQueryScope, clearQueryCache, invalidate, fetchQuery, prefetch, useQuery } from '../../lib/query';

describe('query cache', () => {
  beforeEach(() => {
    clearQueryCache();
    localStorage.getItem.mockReturnValue(null);
  });

  it('dedupes concurrent fetches for the same key', async () => {
    const fetcher = vi.fn().mockResolvedValue(1);
    await Promise.all([fetchQuery('a', fetcher), fetchQuery('a', fetcher)]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('serves cached data without refetching while fresh', async () => {
    const fetcher = vi.fn().mockResolvedValue({ n: 1 });
    await fetchQuery('b', fetcher);
    const { result } = renderHook(() => useQuery('b', fetcher, { staleMs: 60_000 }));
    expect(result.current.data).toEqual({ n: 1 });
    expect(result.current.isLoading).toBe(false);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('keeps showing old data while revalidating stale data (no spinner)', async () => {
    let n = 0;
    const fetcher = vi.fn(async () => ++n);
    await fetchQuery('c', fetcher);
    const { result } = renderHook(() => useQuery('c', fetcher, { staleMs: 0 }));
    expect(result.current.data).toBe(1);
    expect(result.current.isLoading).toBe(false);
    await waitFor(() => expect(result.current.data).toBe(2));
  });

  it('refresh asks for fresh data', async () => {
    const fetcher = vi.fn().mockResolvedValue('x');
    const { result } = renderHook(() => useQuery('d', fetcher));
    await waitFor(() => expect(result.current.data).toBe('x'));
    await act(() => result.current.refresh());
    expect(fetcher).toHaveBeenLastCalledWith({ fresh: true });
  });

  it('hydrates from localStorage after a reload', () => {
    localStorage.getItem.mockImplementation((k) =>
      k.endsWith(':e') ? JSON.stringify({ data: 'saved', updatedAt: Date.now() }) : null);
    const fetcher = vi.fn().mockResolvedValue('new');
    const { result } = renderHook(() => useQuery('e', fetcher, { staleMs: 60_000 }));
    expect(result.current.data).toBe('saved');
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('reports an error only when there is no data to show', async () => {
    const { result } = renderHook(() => useQuery('f', () => Promise.reject(new Error('boom'))));
    await waitFor(() => expect(result.current.error?.message).toBe('boom'));
  });

  it('prefetch skips fresh entries', async () => {
    const fetcher = vi.fn().mockResolvedValue(1);
    await fetchQuery('g', fetcher);
    prefetch('g', fetcher, 60_000);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});

it('discards an old account response even when a new request uses the same key', async () => {
  clearQueryCache();
  setQueryScope('first');
  let release;
  const pending = fetchQuery('private', () => new Promise(resolve => { release = resolve; }));
  await Promise.resolve();
  setQueryScope('second');
  await fetchQuery('private', async () => 'second result');
  release('first result');
  await pending;
  const { result } = renderHook(() => useQuery('private', vi.fn()));
  expect(result.current.data).toBe('second result');
  expect(localStorage.setItem).not.toHaveBeenCalledWith('ot:q:second:private', expect.stringContaining('first result'));
});

it('does not repopulate the cache after sign-out', async () => {
  clearQueryCache();
  setQueryScope('private');
  let release;
  const pending = fetchQuery('detail', () => new Promise(resolve => { release = resolve; }));
  await Promise.resolve();
  clearQueryCache();
  localStorage.setItem.mockClear();
  release('private result');
  await pending;
  expect(localStorage.setItem).not.toHaveBeenCalled();
});

it('expires the saved copy too, so a page reload does not bring old data back as fresh', async () => {
  const store = new Map([['ot:q:me:access', JSON.stringify({ data: 'old', updatedAt: Date.now() })], ['ot:q:me:other', JSON.stringify({ data: 'keep', updatedAt: 5 })]]);
  vi.stubGlobal('localStorage', {
    get length() { return store.size; },
    key: (i) => [...store.keys()][i] ?? null,
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
    removeItem: (k) => store.delete(k),
  });
  setQueryScope('me');
  invalidate('access'); // never read into memory on this page load
  vi.unstubAllGlobals();
  expect(JSON.parse(store.get('ot:q:me:access'))).toEqual({ data: 'old', updatedAt: 0 });
  expect(JSON.parse(store.get('ot:q:me:other')).updatedAt).toBe(5);
});
