import { validate } from "./model.ts";
import type { Song, VersionRef } from "./types.ts";
export function libraryIndex(songs: Song[], includeLines = true) {
  const versions = songs
    .flatMap((s) => s.versions.map((v) => ({ s, v })))
    .sort((a, b) => b.v.visited - a.v.visited);
  const lines = (includeLines ? versions : [])
    .flatMap(({ s, v }) => v.lines.map((l) => ({ s, v, l })))
    .sort((a, b) => b.l.date - a.l.date);
  const pending = lines.filter((x) => x.l.grade && x.l.grade !== "已唱顺");
  const recent = pending[0] || versions[0];
  const lastVisit = new Map<Song, number>();
  // Versions are already ordered by most recent practice.
  for (const { s, v } of versions)
    if (!lastVisit.has(s)) lastVisit.set(s, v.visited);
  const library = [...songs].sort(
    (a, b) =>
      Number(a.id === "demo") - Number(b.id === "demo") ||
      (lastVisit.get(b) ?? -Infinity) - (lastVisit.get(a) ?? -Infinity),
  );
  return { versions, lines, pending, recent, library };
}
export function planImport(
  songs: Song[],
  versions: VersionRef[],
  incoming: Song[],
) {
  const duplicateVideos: Song[] = [],
    conflicts: Song[] = [],
    additions: Song[] = [];
  if (incoming.length) {
    const ids = new Set(songs.map((song) => song.id));
    const owners = new Map<string, string | null>();
    for (const { s, v } of versions) {
      const owner = owners.get(v.key);
      owners.set(v.key, owner === undefined || owner === s.id ? s.id : null);
    }
    for (const song of incoming) {
      if (
        song.versions.some(
          (v) => owners.has(v.key) && owners.get(v.key) !== song.id,
        )
      )
        duplicateVideos.push(song);
      else if (ids.has(song.id)) conflicts.push(song);
      else additions.push(song);
    }
  }
  return { duplicateVideos, conflicts, additions };
}

export function parseBackup(text: string, versions: VersionRef[]) {
  const imported = validate(JSON.parse(text));
  // Backups made before calibration support have no offset.
  const existing = new Map(versions.map(({ v }) => [v.key, v.lyricLeadMs]));
  for (const song of imported)
    for (const v of song.versions) {
      if (
        v.key !== "demo" &&
        !v.key.startsWith("local:") &&
        !v.key.startsWith("yt:")
      )
        v.lyricLeadMs ??= existing.get(v.key) ?? 0;
    }
  return imported;
}

export function mergeBackup(
  songs: Song[],
  { conflicts, additions }: ReturnType<typeof planImport>,
  replace: boolean,
) {
  const next = [
    ...songs.filter((s) => !replace || !conflicts.some((x) => x.id === s.id)),
    ...additions,
    ...(replace ? conflicts : []),
  ];
  return validate({ version: 1, songs: next });
}
