import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { keys } from '@/services/workApi';

describe('cache keys', () => {
  it('keeps an issue context separate from the context of its repository', () => {
    expect(keys.context('o', 'r', 7)).not.toBe(keys.repoContext('o', 'r'));
    expect(keys.context('o', 'r', 7)).not.toBe(keys.context('o', 'r', 8));
  });

  it('never defines the same key twice (the last one silently wins)', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/services/workApi.js'), 'utf8');
    const block = source.slice(source.indexOf('export const keys = {'));
    const names = [...block.slice(0, block.indexOf('\n};')).matchAll(/^ {2}(\w+):/gm)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(20);
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
  });
});
