import type { ChartPath, Content, SkillDef, SkillTreeNodeDef, SpecialtyDef } from '../../sim/content/types.ts';
import { isFields } from '../../sim/content/read.ts';
import type { KeyValueStore } from '../backend/backend.ts';
import { INVITE_LINK, sanitizeInviteName } from '../party/invite-link.ts';

export const BUILD_SHARE = {
  param: 'build',
  prefix: 'v1.',
  storageKey: 'the-lost-storm.shared-build.v1',
  maxNodes: 256,
  maxSkills: 8,
  maxNameChars: 40,
  maxEncodedChars: 4096,
} as const;

export interface SharedBuild {
  readonly name: string | null;
  readonly hero: string;
  readonly level: number;
  readonly allocated: readonly string[];
  readonly bar: readonly (string | null)[];
}

export interface BuildSummary {
  readonly title: string;
  readonly pathName: string | null;
  readonly pathTint: string;
  readonly specialtyName: string | null;
  readonly skills: readonly string[];
  readonly notables: readonly string[];
  readonly points: number;
}

interface WireBuild {
  readonly h: string;
  readonly l: number;
  readonly n?: string;
  readonly a: readonly string[];
  readonly b: readonly (string | null)[];
}

const DEFAULT_TINT: string = '#8fd8ff';

function toBase64Url(text: string): string {
  const bytes: Uint8Array = new TextEncoder().encode(text);
  let binary: string = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(encoded: string): string | null {
  try {
    const padded: string = encoded.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(encoded.length / 4) * 4, '=');
    const binary: string = atob(padded);
    const bytes: Uint8Array = new Uint8Array(binary.length);
    for (let index: number = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

function cleanName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  return sanitizeInviteName(raw);
}

export function encodeBuild(content: Content, build: SharedBuild): string {
  const validNodes: ReadonlySet<string> = new Set<string>(content.skillTree.map((node: SkillTreeNodeDef): string => node.id));
  const seen: Set<string> = new Set<string>();
  const allocated: string[] = [];
  for (const id of build.allocated) {
    if (validNodes.has(id) && !seen.has(id) && allocated.length < BUILD_SHARE.maxNodes) {
      seen.add(id);
      allocated.push(id);
    }
  }
  allocated.sort();
  const bar: (string | null)[] = build.bar.slice(0, BUILD_SHARE.maxSkills).map((id: string | null): string | null => (id !== null && content.skills.has(id) ? id : null));
  const safeName: string | null = cleanName(build.name);
  const wire: WireBuild = safeName === null
    ? { h: build.hero, l: Math.max(1, Math.min(999, Math.round(build.level))), a: allocated, b: bar }
    : { h: build.hero, l: Math.max(1, Math.min(999, Math.round(build.level))), n: safeName, a: allocated, b: bar };
  return `${BUILD_SHARE.prefix}${toBase64Url(JSON.stringify(wire))}`;
}

export function decodeBuild(content: Content, raw: string | null): SharedBuild | null {
  if (raw === null || raw.length > BUILD_SHARE.maxEncodedChars || !raw.startsWith(BUILD_SHARE.prefix)) return null;
  const decoded: string | null = fromBase64Url(raw.slice(BUILD_SHARE.prefix.length));
  if (decoded === null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(decoded);
  } catch {
    return null;
  }
  if (!isFields(parsed)) return null;
  const hero: unknown = parsed['h'];
  const level: unknown = parsed['l'];
  const rawNodes: unknown = parsed['a'];
  const rawBar: unknown = parsed['b'];
  if (typeof hero !== 'string' || hero === '' || typeof level !== 'number' || !Number.isFinite(level) || level < 1 || !Array.isArray(rawNodes) || !Array.isArray(rawBar)) return null;
  const validNodes: ReadonlySet<string> = new Set<string>(content.skillTree.map((node: SkillTreeNodeDef): string => node.id));
  const seen: Set<string> = new Set<string>();
  const allocated: string[] = [];
  for (const entry of rawNodes.slice(0, BUILD_SHARE.maxNodes)) {
    if (typeof entry !== 'string' || !validNodes.has(entry) || seen.has(entry)) continue;
    seen.add(entry);
    allocated.push(entry);
  }
  const bar: (string | null)[] = rawBar.slice(0, BUILD_SHARE.maxSkills).map((entry: unknown): string | null => {
    if (typeof entry !== 'string' || !content.skills.has(entry)) return null;
    return entry;
  });
  return { name: cleanName(parsed['n']), hero, level: Math.min(999, Math.round(level)), allocated, bar };
}

export function buildShareUrl(site: string | null, content: Content, build: SharedBuild): string | null {
  if (site === null) return null;
  const base: string = site.replace(/\/+$/, '');
  const url: URL = new URL(`${base}/play/`);
  url.searchParams.set(BUILD_SHARE.param, encodeBuild(content, build));
  url.searchParams.set(INVITE_LINK.sourceParam, INVITE_LINK.sourceValue);
  return url.toString();
}

export function captureSharedBuild(search: string, content: Content, store: KeyValueStore): SharedBuild | null {
  const params: URLSearchParams = new URLSearchParams(search);
  if (params.has(BUILD_SHARE.param)) {
    const fromUrl: string | null = params.get(BUILD_SHARE.param);
    const parsed: SharedBuild | null = decodeBuild(content, fromUrl);
    if (parsed !== null && fromUrl !== null) {
      store.write(BUILD_SHARE.storageKey, fromUrl);
      return parsed;
    }
    store.remove(BUILD_SHARE.storageKey);
    return null;
  }
  return decodeBuild(content, store.read(BUILD_SHARE.storageKey));
}

export function readStoredBuild(content: Content, store: KeyValueStore): SharedBuild | null {
  return decodeBuild(content, store.read(BUILD_SHARE.storageKey));
}

export function clearStoredBuild(store: KeyValueStore): void {
  store.remove(BUILD_SHARE.storageKey);
}

export function sharedBuildLine(content: Content, build: SharedBuild, touch: boolean): string | null {
  if (build.allocated.length === 0) return null;
  const where: string = touch ? 'Open Skills in game to follow it' : 'Open the Skill Tree (T) in game to follow it';
  return `Shared build: ${summarizeBuild(content, build).title}. ${where}`;
}

export function summarizeBuild(content: Content, build: SharedBuild): BuildSummary {
  const byId: ReadonlyMap<string, SkillTreeNodeDef> = new Map<string, SkillTreeNodeDef>(content.skillTree.map((node: SkillTreeNodeDef): [string, SkillTreeNodeDef] => [node.id, node]));
  const pathCounts: Map<string, number> = new Map<string, number>();
  const specialtyCounts: Map<string, number> = new Map<string, number>();
  const notables: string[] = [];
  for (const id of build.allocated) {
    const node: SkillTreeNodeDef | undefined = byId.get(id);
    if (node === undefined) continue;
    if (node.path !== '') pathCounts.set(node.path, (pathCounts.get(node.path) ?? 0) + 1);
    if (node.specialty !== null) specialtyCounts.set(node.specialty, (specialtyCounts.get(node.specialty) ?? 0) + 1);
    if (node.kind === 'keystone' || node.kind === 'notable') notables.push(node.name);
  }
  let topPath: ChartPath | null = null;
  let topPathCount: number = 0;
  for (const [id, count] of pathCounts) {
    if (count > topPathCount) {
      topPath = content.chart.paths.find((path: ChartPath): boolean => path.id === id) ?? null;
      topPathCount = count;
    }
  }
  let topSpecialty: SpecialtyDef | null = null;
  let topSpecialtyCount: number = 0;
  for (const [id, count] of specialtyCounts) {
    if (count > topSpecialtyCount) {
      topSpecialty = content.chart.specialties.find((entry: SpecialtyDef): boolean => entry.id === id) ?? null;
      topSpecialtyCount = count;
    }
  }
  const skills: string[] = [];
  for (const id of build.bar) {
    if (id === null) continue;
    const skill: SkillDef | undefined = content.skills.get(id);
    if (skill !== undefined && !skills.includes(skill.name)) skills.push(skill.name);
  }
  const labelText: string = topSpecialty?.name ?? topPath?.name ?? 'Wanderer';
  const title: string = build.name === null ? `Level ${String(build.level)} ${labelText}` : `${build.name} · Level ${String(build.level)} ${labelText}`;
  return {
    title,
    pathName: topPath?.name ?? null,
    pathTint: topPath?.tint ?? DEFAULT_TINT,
    specialtyName: topSpecialty?.name ?? null,
    skills,
    notables: notables.slice(0, 6),
    points: build.allocated.length,
  };
}
