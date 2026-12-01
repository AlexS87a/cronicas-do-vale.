import assert from 'node:assert/strict';
import { test } from 'node:test';
import { worldIn } from '../../test/support.ts';
import { loadContent } from '../../sim/content/content.ts';
import type { Content } from '../../sim/content/types.ts';
import { frameFor, freshSent } from '../../sim/copy/frame.ts';
import type { World } from '../../sim/world/types.ts';
import type { ServerFrame } from '../backend/live-protocol.ts';
import { readServerFrame } from '../backend/live-protocol.ts';
import { copyCommandFrame } from './copy-protocol.ts';

const content: Content = loadContent();

void test('a copy frame from the server is read with its frame and events', (): void => {
  const world: World = worldIn(content, 'under_hall', 3);
  const data: string = JSON.stringify({ type: 'copy_frame', frame: frameFor(world, world.player.id, freshSent()), events: [] });
  const read: ServerFrame | null = readServerFrame(data);
  assert.ok(read !== null && read.type === 'copy' && read.frame.type === 'copy_frame');
  assert.equal(read.frame.frame.hero, world.player.id);
  assert.deepEqual(read.frame.events, []);
});

void test('entering and leaving a copy are read, and malformed copy frames are refused', (): void => {
  assert.deepEqual(readServerFrame(JSON.stringify({ type: 'copy_enter', zone: 'under_hall', hero: 4 })), { type: 'copy', frame: { type: 'copy_enter', zone: 'under_hall', hero: 4 } });
  assert.deepEqual(readServerFrame(JSON.stringify({ type: 'copy_left', reason: 'closed' })), { type: 'copy', frame: { type: 'copy_left', reason: 'closed' } });
  assert.equal(readServerFrame(JSON.stringify({ type: 'copy_left', reason: 'gone' })), null);
  assert.equal(readServerFrame(JSON.stringify({ type: 'copy_enter', zone: '', hero: 4 })), null);
  assert.equal(readServerFrame(JSON.stringify({ type: 'copy_frame', frame: { hero: 'x' }, events: [] })), null);
  assert.equal(readServerFrame(JSON.stringify({ type: 'copy_frame', frame: frameFor(worldIn(content, 'under_hall', 3), 1, freshSent()), events: 'none' })), null);
});

void test('a command for the copy travels as its own frame', (): void => {
  assert.deepEqual(JSON.parse(copyCommandFrame({ type: 'stop' })), { type: 'copy_command', command: { type: 'stop' } });
});
