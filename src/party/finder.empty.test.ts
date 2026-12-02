import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptyText, FINDER } from './finder.ts';

void test('the empty line asks to list only someone who can, tells a listed leader theirs is listed, and stays quiet for a member', (): void => {
  assert.equal(emptyText('list'), FINDER.empty);
  assert.equal(emptyText('stop'), FINDER.emptyListed);
  assert.equal(emptyText('none'), FINDER.emptyQuiet);
});
