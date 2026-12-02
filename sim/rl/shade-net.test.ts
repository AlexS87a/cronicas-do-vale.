import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SHADE_ACTIONS, SHADE_OBS, shadeFingerprint } from './shade-contract.ts';
import type { ShadeNet } from './shade-net.ts';
import { readShadeNet, shadeChoice, shadeLogits, shadeNetFits, writeShadeNet } from './shade-net.ts';

function layer(inputs: number, outputs: number, fill: (row: number, column: number) => number): ShadeNet['layers'][number] {
  const weights: Float32Array = new Float32Array(inputs * outputs);
  for (let row: number = 0; row < outputs; row += 1) for (let column: number = 0; column < inputs; column += 1) weights[row * inputs + column] = fill(row, column);
  return { inputs, outputs, weights, bias: new Float32Array(outputs) };
}

function favouring(action: number): ShadeNet {
  return { fingerprint: shadeFingerprint(), layers: [layer(SHADE_OBS, 2, (): number => 0), { ...layer(2, SHADE_ACTIONS, (): number => 0), bias: Float32Array.from({ length: SHADE_ACTIONS }, (_unused: unknown, index: number): number => (index === action ? 100 : index)) }] };
}

void test('a written shade model reads back to the same layers and answers the same', (): void => {
  const net: ShadeNet = favouring(3);
  const read: ShadeNet = readShadeNet(writeShadeNet(net));
  assert.ok(shadeNetFits(read));
  assert.deepEqual(read.layers.map((one): number[] => [one.inputs, one.outputs]), [[SHADE_OBS, 2], [2, SHADE_ACTIONS]]);
  assert.deepEqual([...shadeLogits(read, new Float32Array(SHADE_OBS))], [...shadeLogits(net, new Float32Array(SHADE_OBS))]);
});

void test('the model picks its best action among the ones the mask allows', (): void => {
  const net: ShadeNet = favouring(3);
  const open: Uint8Array = new Uint8Array(SHADE_ACTIONS).fill(1);
  assert.equal(shadeChoice(net, new Float32Array(SHADE_OBS), open), 3);
  open[3] = 0;
  assert.equal(shadeChoice(net, new Float32Array(SHADE_OBS), open), SHADE_ACTIONS - 1);
});

void test('a model for another contract does not fit, and broken bytes are refused', (): void => {
  assert.ok(!shadeNetFits({ ...favouring(0), fingerprint: 'other' }));
  assert.throws((): ShadeNet => readShadeNet(new Uint8Array(16)), /magic/);
  const bytes: Uint8Array = writeShadeNet(favouring(0));
  assert.throws((): ShadeNet => readShadeNet(bytes.subarray(0, bytes.length - 4)), /ends before/);
  const longer: Uint8Array = new Uint8Array(bytes.length + 4);
  longer.set(bytes);
  assert.throws((): ShadeNet => readShadeNet(longer), /past its last layer/);
});
