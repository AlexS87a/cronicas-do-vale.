import assert from 'node:assert/strict';
import { test } from 'node:test';
import { worldIn } from '../../test/support.ts';
import { loadContent } from '../content/content.ts';
import type { World } from '../world/types.ts';
import { frameFor, freshSent } from './frame.ts';
import type { CopyServerFrame } from './protocol.ts';
import { readCopyServerFrame, readSeq } from './protocol.ts';

void test('a frame names the last command the copy has applied, and anything but a whole number from zero up reads as none', (): void => {
  const world: World = worldIn(loadContent(), 'under_hall', 3);
  const frame = frameFor(world, world.player.id, freshSent());
  const read = (ack: unknown): CopyServerFrame | null => readCopyServerFrame({ type: 'copy_frame', frame: JSON.parse(JSON.stringify(frame)), events: [], ack });
  const acked: CopyServerFrame | null = read(12);
  assert.ok(acked !== null && acked.type === 'copy_frame');
  assert.equal(acked.ack, 12);
  assert.equal(readSeq(0), 0);
  for (const wrong of [-3, 1.5, '4', null, undefined]) assert.equal(readSeq(wrong), null);
});
