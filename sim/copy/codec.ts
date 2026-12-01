import type { Content } from '../content/types.ts';
import { isFields } from '../content/read.ts';

export const CODEC = {
  ref: '$c',
  map: '$m',
  set: '$s',
  bytes: '$b',
  typed: '$t',
  entity: '$e',
  number: '$n',
  missing: '$u',
  patch: '$p',
} as const;

export type PathStep = string | number;

export interface ContentIndex {
  readonly content: Content;
  readonly paths: ReadonlyMap<object, readonly PathStep[]>;
}

export interface EntityRef {
  readonly list: string;
  readonly id: number;
}

export type EntityFinder = (ref: EntityRef) => object | null;

const indexes: WeakMap<Content, ContentIndex> = new WeakMap<Content, ContentIndex>();

function walk(value: unknown, path: readonly PathStep[], paths: Map<object, readonly PathStep[]>): void {
  if (typeof value !== 'object' || value === null || paths.has(value) || ArrayBuffer.isView(value)) return;
  paths.set(value, path);
  if (value instanceof Map) {
    for (const [key, entry] of value) if (typeof key === 'string' || typeof key === 'number') walk(entry, [...path, key], paths);
    return;
  }
  if (value instanceof Set) return;
  if (Array.isArray(value)) {
    value.forEach((entry: unknown, index: number): void => {
      walk(entry, [...path, index], paths);
    });
    return;
  }
  for (const [key, entry] of Object.entries(value)) walk(entry, [...path, key], paths);
}

export function contentIndex(content: Content): ContentIndex {
  const known: ContentIndex | undefined = indexes.get(content);
  if (known !== undefined) return known;
  const paths: Map<object, readonly PathStep[]> = new Map<object, readonly PathStep[]>();
  for (const [key, entry] of Object.entries(content)) walk(entry, [key], paths);
  const index: ContentIndex = { content, paths };
  indexes.set(content, index);
  return index;
}

export function byteRuns(bytes: Uint8Array): number[] {
  const out: number[] = [];
  let at: number = 0;
  while (at < bytes.length) {
    const value: number = bytes[at] ?? 0;
    let end: number = at + 1;
    while (end < bytes.length && bytes[end] === value) end += 1;
    out.push(value, end - at);
    at = end;
  }
  return out;
}

function fromRuns(runs: readonly number[]): Uint8Array {
  let length: number = 0;
  for (let at: number = 1; at < runs.length; at += 2) length += runs[at] ?? 0;
  const bytes: Uint8Array = new Uint8Array(length);
  let cell: number = 0;
  for (let at: number = 0; at + 1 < runs.length; at += 2) {
    const count: number = runs[at + 1] ?? 0;
    bytes.fill(runs[at] ?? 0, cell, cell + count);
    cell += count;
  }
  return bytes;
}

export function isPlainRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return isFields(value) && Object.keys(value).every((key: string): boolean => !key.startsWith('$'));
}

type TypedArray = Int8Array | Uint8ClampedArray | Int16Array | Uint16Array | Int32Array | Uint32Array | Float32Array | Float64Array;

const TYPED: Readonly<Record<string, (values: readonly number[]) => TypedArray>> = {
  Int8Array: (values: readonly number[]): TypedArray => Int8Array.from(values),
  Uint8ClampedArray: (values: readonly number[]): TypedArray => Uint8ClampedArray.from(values),
  Int16Array: (values: readonly number[]): TypedArray => Int16Array.from(values),
  Uint16Array: (values: readonly number[]): TypedArray => Uint16Array.from(values),
  Int32Array: (values: readonly number[]): TypedArray => Int32Array.from(values),
  Uint32Array: (values: readonly number[]): TypedArray => Uint32Array.from(values),
  Float32Array: (values: readonly number[]): TypedArray => Float32Array.from(values),
  Float64Array: (values: readonly number[]): TypedArray => Float64Array.from(values),
};

function numbersOf(view: ArrayBufferView): Iterable<number> | null {
  if (view instanceof Int8Array || view instanceof Uint8ClampedArray || view instanceof Int16Array || view instanceof Uint16Array) return view;
  if (view instanceof Int32Array || view instanceof Uint32Array || view instanceof Float32Array || view instanceof Float64Array) return view;
  return null;
}

function encodeTyped(view: ArrayBufferView): unknown[] {
  const numbers: Iterable<number> | null = numbersOf(view);
  if (numbers === null) throw new Error(`the codec cannot carry a ${view.constructor.name}`);
  return [view.constructor.name, Array.from(numbers, encodeNumber)];
}

function encodeNumber(value: number): unknown {
  return Number.isFinite(value) ? value : { [CODEC.number]: String(value) };
}

export function encodeValue(index: ContentIndex, value: unknown, entities: ReadonlyMap<object, EntityRef> = new Map<object, EntityRef>()): unknown {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return encodeNumber(value);
  if (value === undefined) return { [CODEC.missing]: 1 };
  if (typeof value !== 'object') return null;
  const path: readonly PathStep[] | undefined = index.paths.get(value);
  if (path !== undefined) return { [CODEC.ref]: path };
  const entity: EntityRef | undefined = entities.get(value);
  if (entity !== undefined) return { [CODEC.entity]: [entity.list, entity.id, encodeValue(index, value)] };
  if (value instanceof Uint8Array) return { [CODEC.bytes]: byteRuns(value) };
  if (ArrayBuffer.isView(value)) return { [CODEC.typed]: encodeTyped(value) };
  if (value instanceof Map) return { [CODEC.map]: [...value].map(([key, entry]: [unknown, unknown]): unknown[] => [encodeValue(index, key, entities), encodeValue(index, entry, entities)]) };
  if (value instanceof Set) return { [CODEC.set]: [...value].map((entry: unknown): unknown => encodeValue(index, entry, entities)) };
  if (Array.isArray(value)) return value.map((entry: unknown): unknown => encodeValue(index, entry, entities));
  const out: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (key.startsWith('$')) throw new Error(`a world value has a key the codec reserves: ${key}`);
    if (entry === undefined || typeof entry === 'function') continue;
    out[key] = encodeValue(index, entry, entities);
  }
  return out;
}

function resolve(content: Content, path: unknown): unknown {
  if (!Array.isArray(path)) throw new Error('a content reference has no path');
  let at: unknown = content;
  for (const step of path) {
    if (at instanceof Map) at = at.get(step);
    else if (Array.isArray(at) && typeof step === 'number') at = at[step];
    else if (isFields(at) && typeof step === 'string') at = at[step];
    else at = undefined;
    if (at === undefined) throw new Error(`a content reference does not resolve: ${path.join('/')}`);
  }
  return at;
}

function decodeNumber(value: unknown): number {
  if (typeof value === 'number') return value;
  if (isFields(value) && typeof value[CODEC.number] === 'string') return Number(value[CODEC.number]);
  throw new Error('a number is malformed');
}

function decodeEntity(content: Content, raw: unknown, find: EntityFinder | null): unknown {
  if (!Array.isArray(raw) || typeof raw[0] !== 'string' || typeof raw[1] !== 'number') throw new Error('an entity reference is malformed');
  const found: object | null = find === null ? null : find({ list: raw[0], id: raw[1] });
  return found ?? decodeValue(content, raw[2], null);
}

function decodeTagged(content: Content, value: Readonly<Record<string, unknown>>, find: EntityFinder | null): { readonly found: boolean; readonly value: unknown } {
  if (CODEC.ref in value) return { found: true, value: resolve(content, value[CODEC.ref]) };
  if (CODEC.number in value) return { found: true, value: decodeNumber(value) };
  if (CODEC.missing in value) return { found: true, value: undefined };
  if (CODEC.entity in value) return { found: true, value: decodeEntity(content, value[CODEC.entity], find) };
  const bytes: unknown = value[CODEC.bytes];
  if (Array.isArray(bytes)) return { found: true, value: fromRuns(bytes.map(decodeNumber)) };
  const typed: unknown = value[CODEC.typed];
  if (Array.isArray(typed)) {
    const make: ((values: readonly number[]) => TypedArray) | undefined = typeof typed[0] === 'string' ? TYPED[typed[0]] : undefined;
    const values: unknown = typed[1];
    if (make === undefined || !Array.isArray(values)) throw new Error('a typed array is malformed');
    return { found: true, value: make(values.map(decodeNumber)) };
  }
  const map: unknown = value[CODEC.map];
  if (Array.isArray(map)) {
    return {
      found: true,
      value: new Map<unknown, unknown>(
        map.map((pair: unknown): [unknown, unknown] => {
          if (!Array.isArray(pair)) throw new Error('a map entry is malformed');
          return [decodeValue(content, pair[0], find), decodeValue(content, pair[1], find)];
        }),
      ),
    };
  }
  const set: unknown = value[CODEC.set];
  if (Array.isArray(set)) return { found: true, value: new Set<unknown>(set.map((entry: unknown): unknown => decodeValue(content, entry, find))) };
  return { found: false, value: null };
}

export function decodeValue(content: Content, value: unknown, find: EntityFinder | null = null): unknown {
  if (Array.isArray(value)) return value.map((entry: unknown): unknown => decodeValue(content, entry, find));
  if (!isFields(value)) return value;
  const tagged: { readonly found: boolean; readonly value: unknown } = decodeTagged(content, value, find);
  if (tagged.found) return tagged.value;
  const out: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) out[key] = decodeValue(content, entry, find);
  return out;
}
