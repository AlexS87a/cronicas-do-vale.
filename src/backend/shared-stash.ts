import type { Content } from '../../sim/content/types.ts';
import { isFields } from '../../sim/content/read.ts';
import { readItemList } from '../../sim/save.ts';
import type { SaveData } from '../../sim/save.ts';
import { mergeStashes } from '../../sim/world/shared-stash.ts';
import type { ItemInstance } from '../../sim/world/types.ts';
import type { CloudStash } from './api.ts';
import type { KeyValueStore } from './backend.ts';
import type { Epochs } from './epoch.ts';
import { readLocalSave, SAVE_KEY } from './local.ts';
import type { LocalCopy } from './local.ts';
import { loadRoster, parkedKey } from './roster-store.ts';
import type { Roster, Slot } from './roster.ts';

export const STASH_KEY: string = 'the-lost-storm.stash.v1';
export const UNANSWERED_KEY: string = 'the-lost-storm.stash-unanswered.v1';
export const UNANSWERED: { readonly kept: number } = { kept: 4 };

export interface StashRecord {
  readonly items: readonly (ItemInstance | null)[];
  readonly gold: number | null;
  readonly account: string | null;
  readonly epoch: number | null;
  readonly revision: number | null;
}

export interface StashOwner {
  readonly account: string;
  readonly epoch: number;
}

export type StashSide = 'device' | 'cloud';

export interface DeviceStash {
  read(): StashRecord | null;
  gathered(): (ItemInstance | null)[];
  gatheredGold(): number;
  keep(items: readonly (ItemInstance | null)[], gold: number | null): boolean;
  adopt(record: StashRecord): void;
  agree(owner: StashOwner, revision: number, sent: readonly (ItemInstance | null)[]): void;
  sending(owner: StashOwner, items: readonly (ItemInstance | null)[]): void;
  answered(): void;
  rebase(owner: StashOwner, cloud: CloudStash, sending: readonly (ItemInstance | null)[] | null, sendingGold?: number | null): boolean;
}

interface Unanswered {
  readonly account: string;
  readonly stashes: readonly string[];
}

function readUnanswered(text: string | null): Unanswered | null {
  if (text === null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isFields(parsed) || typeof parsed['account'] !== 'string' || !Array.isArray(parsed['stashes'])) return null;
  const stashes: readonly unknown[] = parsed['stashes'];
  return { account: parsed['account'], stashes: stashes.filter((each: unknown): each is string => typeof each === 'string') };
}

function wholeOrNull(value: unknown): number | null | undefined {
  if (value === null) return null;
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

export function readStashRecord(content: Content, text: string | null): StashRecord | null {
  if (text === null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isFields(parsed) || !Array.isArray(parsed['items'])) return null;
  const account: unknown = parsed['account'];
  const epoch: number | null | undefined = wholeOrNull(parsed['epoch']);
  const revision: number | null | undefined = wholeOrNull(parsed['revision']);
  const gold: number | null | undefined = wholeOrNull(parsed['gold'] ?? null);
  if ((account !== null && typeof account !== 'string') || epoch === undefined || revision === undefined || gold === undefined) return null;
  return { items: readItemList(content, parsed['items']), gold, account, epoch, revision };
}

export function serializeStashRecord(record: StashRecord): string {
  return JSON.stringify(record);
}

export function chooseStash(device: StashRecord | null, cloud: CloudStash, owner: StashOwner): StashSide {
  if (device !== null && device.revision === null && cloud.revision === 0) return 'device';
  if (device === null || device.account !== owner.account || device.epoch !== owner.epoch) return 'cloud';
  return device.revision === cloud.revision ? 'device' : 'cloud';
}

export interface HeldStash {
  readonly owner: StashOwner;
  readonly items: readonly (ItemInstance | null)[];
  readonly gold: number | null;
}

export function heldStash(device: StashRecord | null, account: string | null): HeldStash | null {
  if (device === null || device.revision === null || device.epoch === null || account === null || device.account !== account) return null;
  return { owner: { account, epoch: device.epoch }, items: device.items, gold: device.gold };
}

export function sharedStash(device: StashRecord | null, cloud: CloudStash, owner: StashOwner): StashRecord {
  if (chooseStash(device, cloud, owner) === 'device' && device !== null) {
    const gold: number | null = cloud.gold === null ? null : (device.gold ?? cloud.gold);
    const agreed: boolean = device.account === owner.account && device.epoch === owner.epoch && device.revision === cloud.revision && device.gold === gold;
    return agreed ? device : { items: device.items, gold, account: owner.account, epoch: owner.epoch, revision: cloud.revision };
  }
  return { items: cloud.items, gold: cloud.gold, account: owner.account, epoch: owner.epoch, revision: cloud.revision };
}

function deviceSaves(content: Content, store: KeyValueStore, epochs: Epochs): readonly SaveData[] {
  const roster: Roster = loadRoster(store);
  const current: number = epochs.current();
  const keys: readonly string[] = [SAVE_KEY, ...roster.slots.filter((slot: Slot): boolean => slot.key !== roster.active).map((slot: Slot): string => parkedKey(SAVE_KEY, slot.key))];
  return keys.flatMap((key: string): SaveData[] => {
    const copy: LocalCopy | null = readLocalSave(content, store.read(key));
    return copy === null || copy.epoch < current ? [] : [copy.save];
  });
}

export function gatherStashes(content: Content, store: KeyValueStore, epochs: Epochs): (ItemInstance | null)[] {
  return mergeStashes(deviceSaves(content, store, epochs).map((save: SaveData): readonly (ItemInstance | null)[] => save.stash));
}

export function gatherGold(content: Content, store: KeyValueStore, epochs: Epochs): number {
  const sum: number = deviceSaves(content, store, epochs).reduce((total: number, save: SaveData): number => total + Math.floor(save.gold), 0);
  return Math.min(sum, Number.MAX_SAFE_INTEGER);
}

export function createDeviceStash(content: Content, store: KeyValueStore, epochs: Epochs): DeviceStash {
  const read = (): StashRecord | null => readStashRecord(content, store.read(STASH_KEY));
  const write = (record: StashRecord): boolean => store.write(STASH_KEY, serializeStashRecord(record));
  return {
    read,
    gathered: (): (ItemInstance | null)[] => gatherStashes(content, store, epochs),
    gatheredGold: (): number => gatherGold(content, store, epochs),
    keep(items: readonly (ItemInstance | null)[], gold: number | null): boolean {
      const held: StashRecord | null = read();
      return write({ items, gold, account: held?.account ?? null, epoch: held?.epoch ?? null, revision: held?.revision ?? null });
    },
    adopt(record: StashRecord): void {
      write(record);
    },
    agree(owner: StashOwner, revision: number, sent: readonly (ItemInstance | null)[]): void {
      const held: StashRecord | null = read();
      if (held === null || held.account !== owner.account) return;
      if (JSON.stringify(held.items) !== JSON.stringify(readItemList(content, sent))) return;
      const raised: boolean = held.epoch !== owner.epoch || held.revision === null || revision > held.revision;
      if (raised) write({ ...held, epoch: owner.epoch, revision });
    },
    sending(owner: StashOwner, items: readonly (ItemInstance | null)[]): void {
      const held: Unanswered | null = readUnanswered(store.read(UNANSWERED_KEY));
      const earlier: readonly string[] = held === null || held.account !== owner.account ? [] : held.stashes;
      const next: string = JSON.stringify(readItemList(content, items));
      const stashes: readonly string[] = [...earlier.filter((each: string): boolean => each !== next), next].slice(-UNANSWERED.kept);
      store.write(UNANSWERED_KEY, JSON.stringify({ account: owner.account, stashes }));
    },
    answered(): void {
      store.remove(UNANSWERED_KEY);
    },
    rebase(owner: StashOwner, cloud: CloudStash, sending: readonly (ItemInstance | null)[] | null, sendingGold: number | null = null): boolean {
      const held: StashRecord | null = read();
      if (held === null || held.account !== owner.account) return false;
      if (sendingGold !== null && cloud.gold !== null && cloud.gold !== sendingGold) return false;
      const unanswered: Unanswered | null = readUnanswered(store.read(UNANSWERED_KEY));
      const landed: string = JSON.stringify(cloud.items);
      const own: boolean = (sending !== null && JSON.stringify(readItemList(content, sending)) === landed) || (unanswered !== null && unanswered.account === owner.account && unanswered.stashes.includes(landed));
      if (!own) return false;
      const written: boolean = write({ ...held, gold: cloud.gold ?? held.gold, epoch: owner.epoch, revision: cloud.revision });
      if (written) store.remove(UNANSWERED_KEY);
      return written;
    },
  };
}
