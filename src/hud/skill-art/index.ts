import { CORE_ART } from './core.ts';
import { HEARTH_ART } from './hearth.ts';
import { SHADOW_ART } from './shadow.ts';
import { STORM_ART } from './storm.ts';
import { TIDE_ART } from './tide.ts';

export const SKILL_ART: ReadonlyMap<string, string> = new Map<string, string>([...CORE_ART, ...STORM_ART, ...TIDE_ART, ...HEARTH_ART, ...SHADOW_ART]);

const PICTURES: Map<string, string> = new Map<string, string>();

export function artPicture(id: string): string | null {
  const known: string | undefined = PICTURES.get(id);
  if (known !== undefined) return known;
  const art: string | undefined = SKILL_ART.get(id);
  if (art === undefined) return null;
  const picture: string = `data:image/svg+xml,${encodeURIComponent(art)}`;
  PICTURES.set(id, picture);
  return picture;
}

export function skillArt(id: string): string | null {
  const picture: string | null = artPicture(id);
  return picture === null ? null : `<img class="skill-art" src="${picture}" alt="" draggable="false" decoding="async">`;
}
