import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AssetManifest } from './manifest.ts';
import { warmPathsInterleaved } from './warm.ts';

const MANIFEST: AssetManifest = {
  sfx: new Map<string, readonly string[]>([
    ['a', ['a1.ogg', 'a2.ogg', 'a3.ogg']],
    ['b', ['b1.ogg']],
    ['c', ['c1.ogg', 'a2.ogg', 'c3.ogg']],
  ]),
  voice: new Map<string, string>(),
  clips: new Map<string, string>(),
};

void test('interleaved warming lists the first take of every sound before later takes and skips duplicates', (): void => {
  assert.deepEqual(warmPathsInterleaved(['a', 'b', 'c', 'missing'], MANIFEST), ['a1.ogg', 'b1.ogg', 'c1.ogg', 'a2.ogg', 'a3.ogg', 'c3.ogg']);
  assert.deepEqual(warmPathsInterleaved([], MANIFEST), []);
});
