import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../content/content.ts';
import type { Content } from '../content/types.ts';
import { toSave } from '../save.ts';
import type { SaveData } from '../save.ts';
import { createWorld } from './create.ts';

const content: Content = loadContent();

void test('a character takes the login gold over the gold in its own save', (): void => {
  const save: SaveData = { ...toSave(createWorld(content, { seed: 1, save: null })), gold: 40 };
  assert.equal(createWorld(content, { seed: 1, save, gold: 31_200 }).player.gold, 31_200);
  assert.equal(createWorld(content, { seed: 1, save: null, gold: 500 }).player.gold, 500);
});

void test('with no login gold a character keeps the gold in its save', (): void => {
  const save: SaveData = { ...toSave(createWorld(content, { seed: 1, save: null })), gold: 40 };
  assert.equal(createWorld(content, { seed: 1, save, gold: null }).player.gold, 40);
  assert.equal(createWorld(content, { seed: 1, save }).player.gold, 40);
});
