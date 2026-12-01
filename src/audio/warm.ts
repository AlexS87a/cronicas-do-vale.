import type { AssetManifest } from './manifest.ts';

export function warmPaths(ids: readonly string[], manifest: AssetManifest): string[] {
  const seen: Set<string> = new Set<string>();
  const paths: string[] = [];
  for (const id of ids) {
    for (const path of manifest.sfx.get(id) ?? []) {
      if (seen.has(path)) continue;
      seen.add(path);
      paths.push(path);
    }
  }
  return paths;
}

export function warmPathsInterleaved(ids: readonly string[], manifest: AssetManifest): string[] {
  const seen: Set<string> = new Set<string>();
  const lists: (readonly string[])[] = [];
  let deepest: number = 0;
  for (const id of ids) {
    const entries: readonly string[] | undefined = manifest.sfx.get(id);
    if (entries === undefined || entries.length === 0) continue;
    lists.push(entries);
    if (entries.length > deepest) deepest = entries.length;
  }
  const paths: string[] = [];
  for (let take: number = 0; take < deepest; take += 1) {
    for (const entries of lists) {
      const path: string | undefined = entries[take];
      if (path === undefined || seen.has(path)) continue;
      seen.add(path);
      paths.push(path);
    }
  }
  return paths;
}

export function warmVoicePaths(ids: readonly string[], manifest: AssetManifest): string[] {
  const paths: Set<string> = new Set<string>();
  for (const id of ids) {
    const path: string | undefined = manifest.voice.get(id);
    if (path !== undefined) paths.add(path);
  }
  return [...paths];
}
