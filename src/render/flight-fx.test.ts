import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Color } from 'three';
import { offset, shapeArena, SHAPE_DT } from '../../test/shape-support.ts';
import { stepWorld } from '../../sim/world/step.ts';
import type { World } from '../../sim/world/types.ts';
import { createFlightFx, FLIGHT_FX, isFlying } from './flight-fx.ts';
import type { BurstOptions } from './particles.ts';

void test('Ember Swift emits takeoff burst, mid-flight trail and landing burst when flight ends', (): void => {
  const world: World = shapeArena(['ember_swift']);
  const rings: number[] = [];
  let sprays: number = 0;
  let flashes: number = 0;
  const fx = createFlightFx(
    {
      spray(_x: number, _y: number, _z: number, _color: Color, count: number, _overrides: Partial<BurstOptions>): void {
        sprays += count;
      },
      ring(_x: number, _z: number, radius: number, _color: Color, _duration: number): void {
        rings.push(radius);
      },
      flashLight(): void {
        flashes += 1;
      },
      colorOf: (hex: string): Color => new Color(hex),
    },
    (): number => 0.3,
  );
  stepWorld(world, [{ type: 'hold', slot: 0, down: true }, { type: 'skill', slot: 0, aim: offset(10, 0), targetId: null }], SHAPE_DT);
  assert.equal(isFlying(world.player), true);
  fx.takeoff(world.player.id, world.player.pos, new Color('#ffae42'), 0.9);
  assert.equal(rings[0], FLIGHT_FX.takeoffRing);
  assert.equal(flashes, 1);
  const afterTakeoff: number = sprays;
  fx.update(0.1, world);
  assert.ok(sprays > afterTakeoff);
  stepWorld(world, [{ type: 'hold', slot: 0, down: false }], SHAPE_DT);
  assert.equal(isFlying(world.player), false);
  fx.update(SHAPE_DT, world);
  assert.equal(rings[1], FLIGHT_FX.landRing);
  assert.equal(flashes, 2);
});
