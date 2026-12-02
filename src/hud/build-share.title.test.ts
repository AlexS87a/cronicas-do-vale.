import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import type { SharedBuild } from './build-share.ts';
import { decodeBuild, sharedBuildLine, summarizeBuild } from './build-share.ts';

const FIREWALKER_LINK: string =
  'v1.eyJoIjoid29tYW4iLCJsIjoyMCwibiI6IkZpcmV3YWxrZXIiLCJhIjpbImJlZHJvY2siLCJnYXRoZXJlZF9jbGFwIiwibW91bnRhaW5fZmFsbHMiLCJzdG9uZV8xIiwic3RvbmVfNCIsInN0b25lXzUiLCJzdG9uZV82Iiwic3RvbmVfNyIsInN0b25lX2JhbmtlZF9maXJlIiwic3RvbmVfYmVsbG93cyIsInN0b25lX2ZpcmVfYnVyc3QiLCJzdG9uZV9mbGFzaG92ZXIiLCJzdG9uZV9oZWxkX2JyZWF0aCIsInN0b25lX3RodW5kZXJjbGFwIiwidGVtcGVyZWRfYm9keSJdLCJiIjpbbnVsbCwidGh1bmRlcmNsYXAiLCJoZWxkX2JyZWF0aCIsImJhbmtlZF9maXJlIiwiZmlyZXdhbGwiLCJkb2RnZV9yb2xsIl19';

void test('sharedBuildLine names the build from its summary and says where to follow it', (): void => {
  const content: Content = loadContent();
  const build: SharedBuild | null = decodeBuild(content, FIREWALKER_LINK);
  assert.ok(build !== null);
  const title: string = summarizeBuild(content, build).title;
  assert.ok(title.startsWith('Firewalker · Level 20 '));
  assert.equal(sharedBuildLine(content, build, false), `Shared build: ${title}. Open the Skill Tree (T) in game to follow it`);
  assert.equal(sharedBuildLine(content, build, true), `Shared build: ${title}. Open Skills in game to follow it`);
});

void test('sharedBuildLine says nothing for a build with no tree nodes to follow', (): void => {
  const content: Content = loadContent();
  const empty: SharedBuild = { name: 'Wren', hero: 'woman', level: 3, allocated: [], bar: [] };
  assert.equal(sharedBuildLine(content, empty, false), null);
});
