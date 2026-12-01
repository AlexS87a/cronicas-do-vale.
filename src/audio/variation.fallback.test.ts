import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pickReadyPath } from './variation.ts';

void test('a cached preferred variant plays directly with nothing extra to warm', (): void => {
  const cached: ReadonlySet<string> = new Set<string>(['a1.ogg', 'a2.ogg']);
  assert.deepEqual(pickReadyPath(['a1.ogg', 'a2.ogg', 'a3.ogg'], 1, (path: string): boolean => cached.has(path)), { play: 'a2.ogg', warm: null });
});

void test('a cold preferred variant falls back to a cached sibling while requesting the preferred one to warm', (): void => {
  const cached: ReadonlySet<string> = new Set<string>(['a1.ogg']);
  assert.deepEqual(pickReadyPath(['a1.ogg', 'a2.ogg', 'a3.ogg'], 2, (path: string): boolean => cached.has(path)), { play: 'a1.ogg', warm: 'a3.ogg' });
});

void test('when no variant is cached yet the preferred variant is loaded directly', (): void => {
  assert.deepEqual(pickReadyPath(['a1.ogg', 'a2.ogg'], 1, (): boolean => false), { play: 'a2.ogg', warm: null });
  assert.equal(pickReadyPath([], 0, (): boolean => false), null);
});
