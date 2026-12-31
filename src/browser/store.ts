import {
  disk,
  connect,
  diskLoad,
  diskCommit,
  readItem,
  writeItems,
} from "./disk";
import { sample, validate } from "../domain/model.ts";
import type { Song, Version } from "../domain/types.ts";
import {
  LibraryConflict,
  type Changes,
  type LibraryRepository,
  type Progress,
  type Snapshot,
} from "../domain/repository.ts";

type CatalogEntry = { id: string; revision: number; keys: string[] };
type Content = Omit<Song, "versions"> & {
  versions: Omit<Version, "pos" | "visited" | "practiceMs">[];
};
const stores = ["library", "songs", "progress"];

function content(song: Song): Content {
  return {
    ...song,
    versions: song.versions.map(
      ({ pos: _p, visited: _t, practiceMs: _m, ...rest }) => rest,
    ),
  };
}
function entry(song: Song, revision: number): CatalogEntry {
  return { id: song.id, revision, keys: song.versions.map((v) => v.key) };
}
function restoreLead(v: Version) {
  if (
    v.lyricLeadMs === undefined &&
    v.key !== "demo" &&
    !v.key.startsWith("local:") &&
    !v.key.startsWith("yt:")
  ) {
    try {
      const offset = Number(localStorage.getItem("uta:lyricLead:" + v.key));
      v.lyricLeadMs =
        Number.isInteger(offset) && Math.abs(offset) <= 5000 ? offset : 0;
    } catch {
      /* Local storage may be disabled independently. */
    }
  }
}
function migrate(db: IDBDatabase, tx: IDBTransaction, oldVersion: number) {
  const meta = oldVersion
    ? tx.objectStore("library")
    : db.createObjectStore("library");
  const songs = db.createObjectStore("songs", { keyPath: "id" });
  const progress = db.createObjectStore("progress", { keyPath: "key" });
  const legacy = meta.get("songs");
  legacy.onsuccess = () => {
    try {
      const data =
        legacy.result === undefined ? [sample()] : validate(legacy.result);
      if (!data.length) throw Error("Empty library");
      for (const song of data) {
        for (const v of song.versions) {
          restoreLead(v);
          progress.add({
            songId: song.id,
            key: v.key,
            pos: v.pos,
            visited: v.visited,
            ...(v.practiceMs ? { practiceMs: v.practiceMs } : {}),
          });
        }
        songs.add(content(song));
      }
      meta.add(
        data.map((s) => entry(s, 1)),
        "catalog",
      );
      // Deletion and all new records belong to the same versionchange transaction.
      if (legacy.result !== undefined) meta.delete("songs");
    } catch {
      tx.abort();
    }
  };
}

function open(onBlocked?: () => void) {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("uta-note", 2);
    request.onblocked = () => onBlocked?.();
    request.onupgradeneeded = (e) =>
      migrate(request.result, request.transaction!, e.oldVersion);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });
}
function read<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function loadSnapshot(db: IDBDatabase): Promise<Snapshot> {
  const tx = db.transaction(stores);
  const [catalog, rows, positions]: [CatalogEntry[], Content[], Progress[]] =
    await Promise.all([
      read(tx.objectStore("library").get("catalog")),
      read(tx.objectStore("songs").getAll()),
      read(tx.objectStore("progress").getAll()),
    ]);
  const byId = new Map(rows.map((row) => [row.id, row]));
  const byKey = new Map(positions.map((p) => [p.key, p]));
  if (!catalog.length || catalog.length !== rows.length)
    throw Error("Invalid catalog");
  const revisions = new Map<string, number>();
  const songs = catalog.map(({ id, revision, keys }) => {
    const row = byId.get(id);
    if (
      !row ||
      !Number.isSafeInteger(revision) ||
      revision < 1 ||
      keys.length !== row.versions.length
    )
      throw Error("Invalid song");
    revisions.set(id, revision);
    const versions = row.versions.map((version, i) => {
      const position = byKey.get(version.key);
      if (!position || position.songId !== id || keys[i] !== version.key)
        throw Error("Invalid progress");
      byKey.delete(version.key);
      const v = {
        ...version,
        pos: position.pos,
        visited: position.visited,
        ...(position.practiceMs ? { practiceMs: position.practiceMs } : {}),
      };
      restoreLead(v);
      return v;
    });
    return { ...row, versions };
  });
  if (byKey.size) throw Error("Orphan progress");
  return { songs: validate({ version: 1, songs }), revisions };
}

// Keep files out of JSON snapshots. Retry uses the same pending blobs.
export const pendingMedia = new Map<string, File>();
export async function localFile(
  key: string,
  replacement?: File,
): Promise<File | undefined> {
  if (!key.startsWith("local:")) throw Error("Invalid media key");
  if (disk) {
    if (!replacement) return readItem<File>("media", key);
    await writeItems("media", [[key, replacement]]);
    return replacement;
  }
  const db = await open();
  try {
    const tx = db.transaction(
      "library",
      replacement ? "readwrite" : "readonly",
    );
    const store = tx.objectStore("library");
    if (!replacement) return await read(store.get(key));
    const catalog: CatalogEntry[] = await read(store.get("catalog"));
    if (!catalog.some((row) => row.keys.includes(key)))
      throw Error("版本不存在");
    store.put(replacement, key);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
    return replacement;
  } finally {
    db.close();
  }
}

function updateContent(
  tx: IDBTransaction,
  current: CatalogEntry[],
  changes: Changes,
) {
  const catalog = new Map(current.map((row) => [row.id, row]));
  const { order } = changes;
  if (
    order &&
    (order.before.length !== current.length ||
      order.before.some((id, i) => current[i].id !== id))
  )
    throw new LibraryConflict();
  for (const { song, expected } of changes.songs) {
    const previous = catalog.get(song.id);
    if ((previous?.revision ?? 0) !== expected) throw new LibraryConflict();
    const updated = entry(song, expected + 1);
    for (const key of previous?.keys ?? []) {
      if (!updated.keys.includes(key)) tx.objectStore("progress").delete(key);
    }
    catalog.set(song.id, updated);
    tx.objectStore("songs").put(content(song));
  }
  const keys = new Set<string>();
  for (const row of catalog.values())
    for (const key of row.keys) {
      if (keys.has(key)) throw new LibraryConflict();
      keys.add(key);
    }
  const next = order
    ? order.after.map((id) => catalog.get(id))
    : Array.from(catalog.values());
  if (next.length !== catalog.size || next.some((x) => !x))
    throw Error("Invalid order");
  const media = tx.objectStore("library");
  for (const old of current)
    for (const key of old.keys)
      if (key.startsWith("local:") && !keys.has(key)) media.delete(key);
  for (const key of keys) {
    const file = pendingMedia.get(key);
    if (file) media.put(file, key);
  }
  media.put(next, "catalog");
}

async function commit(db: IDBDatabase, changes: Changes) {
  const contentChanged = !!(changes.songs.length || changes.order);
  const tx = db.transaction(
    contentChanged ? stores : ["progress"],
    "readwrite",
  );
  const finished = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? Error("Aborted"));
  });
  const progress = tx.objectStore("progress");
  try {
    const newKeys = new Set<string>();
    if (contentChanged) {
      const current: CatalogEntry[] = await read(
        tx.objectStore("library").get("catalog"),
      );
      const known = new Map(current.map((row) => [row.id, row.keys]));
      for (const { song } of changes.songs) {
        for (const { key } of song.versions)
          if (!known.get(song.id)?.includes(key)) newKeys.add(key);
      }
      updateContent(tx, current, changes);
    }
    const reset = new Set(
      changes.songs.filter((s) => s.resetProgress).map((s) => s.song.id),
    );
    const records: (Progress | undefined)[] = await Promise.all(
      changes.progress.map((p) => read(progress.get(p.key))),
    );
    changes.progress.forEach((p, i) => {
      const previous = records[i];
      if (
        (!previous && !newKeys.has(p.key)) ||
        (previous && previous.songId !== p.songId)
      )
        throw new LibraryConflict();
      // An ordinary edit cannot rewind playback saved by another tab. Backup replacement is explicit.
      if (!previous || reset.has(p.songId)) {
        progress.put(p);
        return;
      }
      const newest = previous.visited > p.visited ? previous : p;
      if (!previous.practiceMs && !p.practiceMs) {
        progress.put(newest);
        return;
      }
      const practiceMs = { ...previous.practiceMs };
      for (const [day, ms] of Object.entries(p.practiceMs ?? {}))
        practiceMs[day] = Math.max(practiceMs[day] ?? 0, ms);
      progress.put({ ...newest, practiceMs });
    });
  } catch (error) {
    try {
      tx.abort();
    } catch {
      /* A failed request can already have aborted the transaction. */
    }
    await finished.catch(() => {});
    throw error;
  }
  await finished;
  for (const { song } of changes.songs)
    for (const v of song.versions) pendingMedia.delete(v.key);
}

export function createBrowserLibrary(): LibraryRepository {
  let connection: Promise<IDBDatabase> | undefined;
  let channel: BroadcastChannel | undefined;
  return {
    onExternalChange(notify) {
      if (typeof BroadcastChannel === "undefined") return () => {};
      const listener = new BroadcastChannel("uta-note:library");
      channel = listener;
      listener.onmessage = notify;
      return () => {
        listener.close();
        if (channel === listener) channel = undefined;
      };
    },
    async load(onBlocked) {
      if (await connect()) return diskLoad();
      connection ??= open(onBlocked);
      return connection.then(loadSnapshot);
    },
    async commit(changes) {
      if (disk) await diskCommit(changes, pendingMedia);
      else {
        if (!connection) throw Error("Library not loaded");
        await commit(await connection, changes);
      }
      // Invalidation only. Never send songs or credentials to another tab.
      if (changes.songs.length || changes.order)
        channel?.postMessage("changed");
    },
  };
}
export const browserLibrary = createBrowserLibrary();

// Read the file index without loading audio or video into JS memory.
export async function mediaInventory(songs: Song[]) {
  if (disk) {
    const items = [];
    for (const s of songs)
      for (const v of s.versions)
        if (v.key.startsWith("local:"))
          items.push({ key: v.key, file: await localFile(v.key) });
    return items;
  }
  const db = await open();
  try {
    const store = db.transaction("library").objectStore("library");
    const keys = songs
      .flatMap((s) => s.versions.map((v) => v.key))
      .filter((k) => k.startsWith("local:"));
    return await Promise.all(
      keys.map(async (key) => ({
        key,
        file: await read<File | undefined>(store.get(key)),
      })),
    );
  } finally {
    db.close();
  }
}

// Fill only absent files. Recheck the catalog inside the write transaction.
export async function restoreMedia(media: { key: string; file: File }[]) {
  if (!media.length) return 0;
  if (disk)
    return writeItems(
      "media",
      media.map((m) => [m.key, m.file]),
      true,
    );
  const db = await open();
  try {
    const tx = db.transaction("library", "readwrite");
    const store = tx.objectStore("library");
    const catalog: CatalogEntry[] = await read(store.get("catalog"));
    const keys = new Set(catalog.flatMap((row) => row.keys));
    let count = 0;
    for (const { key, file } of media) {
      if (!keys.has(key) || !key.startsWith("local:")) continue;
      const lookup = store.getKey(key);
      lookup.onsuccess = () => {
        if (lookup.result === undefined) {
          store.add(file, key);
          count++;
        }
      };
    }
    return await new Promise<number>((resolve, reject) => {
      tx.oncomplete = () => resolve(count);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
