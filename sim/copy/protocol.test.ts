import assert from 'node:assert/strict';
import { test } from 'node:test';
import { worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { Content } from '../content/types.ts';
import type { World } from '../world/types.ts';
import { frameFor, freshSent } from './frame.ts';
import type { CopyServerFrame } from './protocol.ts';
import { copyCommandFrame, readCopyServerFrame } from './protocol.ts';

const content: Content = loadContent();

function read(value: object): CopyServerFrame | null {
  const parsed: unknown = JSON.parse(JSON.stringify(value));
  assert.ok(typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed));
  return readCopyServerFrame(Object.fromEntries(Object.entries(parsed)));
}

void test('a copy frame from the server is read with its frame and events', (): void => {
  const world: World = worldIn(content, 'under_hall', 3);
  const frame: CopyServerFrame | null = read({ type: 'copy_frame', frame: frameFor(world, world.player.id, freshSent()), events: [] });
  assert.ok(frame !== null && frame.type === 'copy_frame');
  assert.equal(frame.frame.hero, world.player.id);
  assert.deepEqual(frame.events, []);
  assert.equal(frame.ack, null);
});

void test('entering and leaving a copy are read, and malformed copy frames are refused', (): void => {
  assert.deepEqual(read({ type: 'copy_enter', zone: 'under_hall', hero: 4 }), { type: 'copy_enter', zone: 'under_hall', hero: 4 });
  assert.deepEqual(read({ type: 'copy_left', reason: 'closed' }), { type: 'copy_left', reason: 'closed' });
  assert.equal(read({ type: 'copy_left', reason: 'gone' }), null);
  assert.equal(read({ type: 'copy_enter', zone: '', hero: 4 }), null);
  assert.equal(read({ type: 'copy_frame', frame: { hero: 'x' }, events: [] }), null);
  assert.equal(read({ type: 'copy_frame', frame: frameFor(worldIn(content, 'under_hall', 3), 1, freshSent()), events: 'none' }), null);
  assert.equal(read({ type: 'said' }), null);
});

void test('a command for the copy travels as its own frame', (): void => {
  assert.deepEqual(JSON.parse(copyCommandFrame({ type: 'stop' }, 7)), { type: 'copy_command', command: { type: 'stop' }, seq: 7 });
});
