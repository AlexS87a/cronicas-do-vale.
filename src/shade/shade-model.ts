import type { MinionBrain } from '../../sim/world/minion-types.ts';
import type { World } from '../../sim/world/types.ts';
import { shadeBrain } from '../../sim/rl/shade-mind.ts';
import type { ShadeNet } from '../../sim/rl/shade-net.ts';
import { readShadeNet, shadeChoice, shadeNetFits } from '../../sim/rl/shade-net.ts';
import { assetUrl } from '../render/asset-url.ts';

export const SHADE_MODEL = {
  path: 'models/rl/shade-pilot.bin',
  missing: 404,
} as const;

export type ShadeModelFetch = (path: string) => Promise<Response>;

export function fetchShadeAsset(path: string): Promise<Response> {
  return fetch(assetUrl(path));
}

export function shadeBrainFrom(bytes: Uint8Array): MinionBrain | null {
  const net: ShadeNet = readShadeNet(bytes);
  if (!shadeNetFits(net)) return null;
  return shadeBrain((obs: Float32Array, mask: Uint8Array): number => shadeChoice(net, obs, mask));
}

export async function loadShadeBrain(world: World, fetchModel: ShadeModelFetch, warn: (message: string) => void): Promise<void> {
  try {
    const response: Response = await fetchModel(SHADE_MODEL.path);
    if (!response.ok) {
      if (response.status !== SHADE_MODEL.missing) warn(`the shades' model answered ${response.status}; they hunt by rule`);
      return;
    }
    const brain: MinionBrain | null = shadeBrainFrom(new Uint8Array(await response.arrayBuffer()));
    if (brain === null) warn("the shades' model was trained for another contract; they hunt by rule");
    world.minionBrain = brain;
  }
  catch (error: unknown) {
    warn(`the shades' model could not load (${String(error)}); they hunt by rule`);
  }
}
