import { SHADE_ACTIONS, SHADE_OBS, shadeFingerprint } from './shade-contract.ts';

export const SHADE_NET = {
  magic: 'LSSH',
  format: 1,
  lengthBytes: 4,
  floatBytes: 4,
} as const;

export interface ShadeLayer {
  readonly inputs: number;
  readonly outputs: number;
  readonly weights: Float32Array;
  readonly bias: Float32Array;
}

export interface ShadeNet {
  readonly fingerprint: string;
  readonly layers: readonly ShadeLayer[];
}

interface ShadeHeader {
  readonly format: number;
  readonly fingerprint: string;
  readonly sizes: readonly number[];
}

function readHeader(raw: unknown): ShadeHeader {
  if (typeof raw !== 'object' || raw === null) throw new Error('a shade model header must be an object');
  const format: unknown = Reflect.get(raw, 'format');
  const fingerprint: unknown = Reflect.get(raw, 'fingerprint');
  const sizes: unknown = Reflect.get(raw, 'sizes');
  if (typeof format !== 'number' || format !== SHADE_NET.format) throw new Error(`a shade model must be format ${SHADE_NET.format}`);
  if (typeof fingerprint !== 'string') throw new Error('a shade model must name its contract fingerprint');
  if (!Array.isArray(sizes) || sizes.length < 2) throw new Error('a shade model must list at least two layer sizes');
  const read: number[] = sizes.map((size: unknown): number => {
    if (typeof size !== 'number' || !Number.isInteger(size) || size < 1) throw new Error('a shade model layer size must be a positive whole number');
    return size;
  });
  return { format, fingerprint, sizes: read };
}

export function readShadeNet(bytes: Uint8Array): ShadeNet {
  const magic: string = String.fromCharCode(...bytes.subarray(0, SHADE_NET.magic.length));
  if (magic !== SHADE_NET.magic) throw new Error('not a shade model: wrong magic');
  const view: DataView = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const headerAt: number = SHADE_NET.magic.length + SHADE_NET.lengthBytes;
  const headerLength: number = view.getUint32(SHADE_NET.magic.length, true);
  const header: ShadeHeader = readHeader(JSON.parse(new TextDecoder().decode(bytes.subarray(headerAt, headerAt + headerLength))));
  let at: number = headerAt + headerLength;
  const take = (count: number): Float32Array => {
    if (at + count * SHADE_NET.floatBytes > bytes.byteLength) throw new Error('a shade model ends before its weights do');
    const out: Float32Array = new Float32Array(count);
    for (let index: number = 0; index < count; index += 1) out[index] = view.getFloat32(at + index * SHADE_NET.floatBytes, true);
    at += count * SHADE_NET.floatBytes;
    return out;
  };
  const layers: ShadeLayer[] = [];
  for (let index: number = 1; index < header.sizes.length; index += 1) {
    const inputs: number = header.sizes[index - 1] ?? 0;
    const outputs: number = header.sizes[index] ?? 0;
    layers.push({ inputs, outputs, weights: take(inputs * outputs), bias: take(outputs) });
  }
  if (at !== bytes.byteLength) throw new Error('a shade model has bytes past its last layer');
  return { fingerprint: header.fingerprint, layers };
}

export function writeShadeNet(net: ShadeNet): Uint8Array<ArrayBuffer> {
  const first: ShadeLayer | undefined = net.layers[0];
  const sizes: number[] = first === undefined ? [] : [first.inputs, ...net.layers.map((layer: ShadeLayer): number => layer.outputs)];
  const header: Uint8Array = new TextEncoder().encode(JSON.stringify({ format: SHADE_NET.format, fingerprint: net.fingerprint, sizes }));
  const floats: number = net.layers.reduce((sum: number, layer: ShadeLayer): number => sum + layer.weights.length + layer.bias.length, 0);
  const headerAt: number = SHADE_NET.magic.length + SHADE_NET.lengthBytes;
  const bytes: Uint8Array<ArrayBuffer> = new Uint8Array(headerAt + header.length + floats * SHADE_NET.floatBytes);
  const view: DataView = new DataView(bytes.buffer);
  bytes.set(new TextEncoder().encode(SHADE_NET.magic), 0);
  view.setUint32(SHADE_NET.magic.length, header.length, true);
  bytes.set(header, headerAt);
  let at: number = headerAt + header.length;
  for (const layer of net.layers) {
    for (const value of [...layer.weights, ...layer.bias]) {
      view.setFloat32(at, value, true);
      at += SHADE_NET.floatBytes;
    }
  }
  return bytes;
}

export function shadeNetFits(net: ShadeNet): boolean {
  const first: ShadeLayer | undefined = net.layers[0];
  const last: ShadeLayer | undefined = net.layers.at(-1);
  return net.fingerprint === shadeFingerprint() && first?.inputs === SHADE_OBS && last?.outputs === SHADE_ACTIONS;
}

export function shadeLogits(net: ShadeNet, obs: Float32Array): Float32Array {
  let input: Float32Array = obs;
  net.layers.forEach((layer: ShadeLayer, depth: number): void => {
    const out: Float32Array = new Float32Array(layer.outputs);
    for (let row: number = 0; row < layer.outputs; row += 1) {
      let sum: number = layer.bias[row] ?? 0;
      const offset: number = row * layer.inputs;
      for (let column: number = 0; column < layer.inputs; column += 1) sum += (layer.weights[offset + column] ?? 0) * (input[column] ?? 0);
      out[row] = depth < net.layers.length - 1 ? Math.tanh(sum) : sum;
    }
    input = out;
  });
  return input;
}

export function shadeChoice(net: ShadeNet, obs: Float32Array, mask: Uint8Array): number {
  const logits: Float32Array = shadeLogits(net, obs);
  let best: number = 0;
  let bestScore: number = Number.NEGATIVE_INFINITY;
  for (let index: number = 0; index < logits.length; index += 1) {
    const score: number = logits[index] ?? Number.NEGATIVE_INFINITY;
    if (mask[index] === 1 && score > bestScore) {
      best = index;
      bestScore = score;
    }
  }
  return best;
}
