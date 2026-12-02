import assert from 'node:assert/strict';
import { test } from 'node:test';
import { condition } from './parse-conditions.ts';
import { ContentError } from './read.ts';

void test('a gold condition reads its amount and refuses zero', (): void => {
  assert.deepEqual(condition({ type: 'gold', atLeast: 50, not: true }, 'talk'), { type: 'gold', atLeast: 50, not: true });
  assert.throws((): unknown => condition({ type: 'gold', atLeast: 0 }, 'talk'), ContentError);
});

void test('a bag condition reads how many free slots it allows, zero included', (): void => {
  assert.deepEqual(condition({ type: 'bag', freeAtMost: 0 }, 'talk'), { type: 'bag', freeAtMost: 0, not: false });
  assert.throws((): unknown => condition({ type: 'bag', freeAtMost: -1 }, 'talk'), ContentError);
  assert.throws((): unknown => condition({ type: 'bag' }, 'talk'), ContentError);
});

void test('an unidentified condition reads how many veiled items it needs', (): void => {
  assert.deepEqual(condition({ type: 'unidentified', atLeast: 1 }, 'talk'), { type: 'unidentified', atLeast: 1, not: false });
  assert.throws((): unknown => condition({ type: 'unidentified', atLeast: 0 }, 'talk'), ContentError);
});
