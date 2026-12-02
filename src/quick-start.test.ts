import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HOST } from './host.ts';
import { HOST as FRAMED } from './host-framed.ts';
import { HOST as PLAYGAMA } from './host-playgama.ts';
import { startsInPlay } from './quick-start.ts';

void test('on a portal a new player goes from the title straight into play', (): void => {
  assert.equal(startsInPlay(FRAMED, false), true);
  assert.equal(startsInPlay(PLAYGAMA, false), true);
});

void test('on a portal a player who has entered before still sees the character sheet', (): void => {
  assert.equal(startsInPlay(FRAMED, true), false);
  assert.equal(startsInPlay(PLAYGAMA, true), false);
});

void test('the site always opens the character sheet', (): void => {
  assert.equal(startsInPlay(HOST, false), false);
  assert.equal(startsInPlay(HOST, true), false);
});
