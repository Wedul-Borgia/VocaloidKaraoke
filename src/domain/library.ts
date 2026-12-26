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
  const library = [...songs].sort(
    (a, b) =>
      Number(a.id === "demo") - Number(b.id === "demo") ||
      Math.max(...b.versions.map((v) => v.visited)) -
        Math.max(...a.versions.map((v) => v.visited)),
  );
  return { versions, lines, pending, recent, library };
}
export function planImport(
  songs: Song[],
  versions: VersionRef[],
  incoming: Song[],
) {
  const duplicateVideos = incoming.filter((song) =>
    song.versions.some((v) =>
      versions.some(
        (existing) => existing.v.key === v.key && existing.s.id !== song.id,
      ),
    ),
  );
  const conflicts = incoming.filter(
    (x) => !duplicateVideos.includes(x) && songs.some((s) => s.id === x.id),
  );
  const additions = incoming.filter(
    (s) => !conflicts.includes(s) && !duplicateVideos.includes(s),
  );
  return { duplicateVideos, conflicts, additions };
}

export function parseBackup(text: string, versions: VersionRef[]) {
  const imported = validate(JSON.parse(text));
  // Backups made before calibration support have no offset.
  const existing = new Map(versions.map(({ v }) => [v.key, v.lyricLeadMs]));
  for (const song of imported)
    for (const v of song.versions) {
      if (v.key !== "demo" && !v.key.startsWith("yt:"))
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
