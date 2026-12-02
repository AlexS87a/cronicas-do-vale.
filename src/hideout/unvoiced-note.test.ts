import assert from 'node:assert/strict';
import { test } from 'node:test';
import { UNVOICED_REASONS } from '../backend/voice-protocol.ts';
import { createUnvoicedNotes, UNVOICED_NOTES } from './unvoiced-note.ts';

void test('each reason a line went unspoken is told once a visit', (): void => {
  const notes = createUnvoicedNotes();
  assert.equal(notes.note('daily'), UNVOICED_NOTES.daily);
  assert.equal(notes.note('daily'), null);
  assert.equal(notes.note('guest'), UNVOICED_NOTES.guest);
  assert.equal(createUnvoicedNotes().note('daily'), UNVOICED_NOTES.daily);
});

void test('every reason has words of its own', (): void => {
  const texts: string[] = UNVOICED_REASONS.map((reason: (typeof UNVOICED_REASONS)[number]): string => UNVOICED_NOTES[reason]);
  assert.equal(new Set<string>(texts).size, UNVOICED_REASONS.length);
});
