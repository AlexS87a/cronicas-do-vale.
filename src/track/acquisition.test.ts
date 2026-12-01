import assert from 'node:assert/strict';
import { test } from 'node:test';
import { acquisitionSource } from './acquisition.ts';

void test('only known campaign labels reach telemetry', (): void => {
  assert.equal(acquisitionSource('?utm_source=Clip&utm_campaign=launch'), 'clip');
  assert.equal(acquisitionSource('?utm_source=https://example.org'), null);
  assert.equal(acquisitionSource('?utm_source='), null);
  assert.equal(acquisitionSource(''), null);
});
