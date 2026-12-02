import assert from 'node:assert/strict';
import { test } from 'node:test';
import player from '../../data/player.json' with { type: 'json' };
import { loadContent, RAW_CONTENT } from './content.ts';
import { contentProblems, parseContent } from './parse.ts';
import { ContentError } from './read.ts';
import type { Content, HeroDef } from './types.ts';

void test('every hero speaks in a voice of their own', (): void => {
  const content: Content = loadContent();
  const voices: string[] = content.player.heroes.map((hero: HeroDef): string => hero.voice);
  assert.equal(new Set<string>(voices).size, content.player.heroes.length);
  assert.deepEqual(contentProblems(content), []);
});

void test('a hero with no voice is refused, and a voice that is not a speech voice id is a problem', (): void => {
  const [first] = player.heroes;
  assert.ok(first !== undefined);
  const silent: Readonly<Record<string, string>> = { id: first.id, name: first.name, rig: first.rig, names: first.names };
  assert.throws((): unknown => parseContent({ ...RAW_CONTENT, player: { ...player, heroes: [silent] } }), ContentError);
  const odd: string[] = contentProblems(parseContent({ ...RAW_CONTENT, player: { ...player, heroes: [{ ...first, voice: 'not a voice' }] } }));
  assert.ok(odd.some((problem: string): boolean => problem.includes('not a speech voice id')));
});
