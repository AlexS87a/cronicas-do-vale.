import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadContent } from '../content/content.ts';
import type { Content, SkillDef } from '../content/types.ts';
import type { ContentIndex, EntityRef } from './codec.ts';
import { CODEC, contentIndex, decodeValue, encodeValue } from './codec.ts';

const content: Content = loadContent();
const index: ContentIndex = contentIndex(content);

function skill(id: string): SkillDef {
  const found: SkillDef | undefined = content.skills.get(id);
  assert.ok(found !== undefined, `the content has ${id}`);
  return found;
}

function travel(value: unknown, entities?: ReadonlyMap<object, EntityRef>): unknown {
  return JSON.parse(JSON.stringify(encodeValue(index, value, entities)));
}

void test('a content def travels as a reference and comes back as the same object', (): void => {
  const cleave: SkillDef = skill('cleave');
  const sent: unknown = travel({ skill: cleave });
  assert.deepEqual(sent, { skill: { [CODEC.ref]: ['skills', 'cleave'] } });
  const back: unknown = decodeValue(content, sent);
  assert.ok(typeof back === 'object' && back !== null && 'skill' in back);
  assert.equal(back.skill, cleave);
});

void test('a resolved skill that is not the content object travels by value and keeps its own numbers', (): void => {
  const cleave: SkillDef = skill('cleave');
  const modded: SkillDef = { ...cleave, cooldown: cleave.cooldown + 3 };
  const back: unknown = decodeValue(content, travel(modded));
  assert.notEqual(back, cleave);
  assert.deepEqual(back, modded);
});

void test('maps, sets, byte and float arrays, missing values and endless numbers survive the trip', (): void => {
  const value = {
    map: new Map<string, number>([['a', 1]]),
    set: new Set<number>([2, 3]),
    bytes: new Uint8Array([0, 0, 0, 1, 1, 0]),
    floats: new Float32Array([0.5, 1.5]),
    cells: new Int32Array([-4, 0, 9]),
    wide: new Float64Array([0.1, Number.NEGATIVE_INFINITY]),
    endless: Number.POSITIVE_INFINITY,
    nothing: null,
  };
  assert.deepEqual(decodeValue(content, travel(value)), value);
  assert.equal(decodeValue(content, travel(undefined)), undefined);
});

void test('an entity in an event resolves to the receiver\'s own object, or to its value when the receiver has none', (): void => {
  const area = { id: 4, pos: { x: 1, z: 2 } };
  const sent: unknown = travel({ area }, new Map<object, EntityRef>([[area, { list: 'areas', id: 4 }]]));
  const own = { id: 4, pos: { x: 1, z: 2 } };
  const found: unknown = decodeValue(content, sent, (ref: EntityRef): object | null => (ref.list === 'areas' && ref.id === 4 ? own : null));
  assert.ok(typeof found === 'object' && found !== null && 'area' in found);
  assert.equal(found.area, own);
  assert.deepEqual(decodeValue(content, sent, (): null => null), { area });
});

void test('a world value with a key the codec reserves, or a view the codec cannot carry, is refused', (): void => {
  assert.throws((): unknown => encodeValue(index, { $c: 1 }));
  assert.throws((): unknown => encodeValue(index, new DataView(new ArrayBuffer(4))));
});
