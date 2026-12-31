import {
  LibraryConflict,
  changesSince,
  type Changes,
  type Snapshot,
} from "../domain/repository";
import { validate, type Song } from "../domain/model";
import type { Take } from "../domain/recording";
import type { Saved } from "../features/companion/memory";

type Bucket = "media" | "recordings" | "models";
type Attachment = {
  id: string;
  type: string;
  name?: string;
  size: number;
  sha256?: string;
};
type Item = { id: string; value: unknown; files: Attachment[] };
export let disk = false;
export let initialized = false;
let epoch: string | undefined;
export function selectBrowserMode(browserOnly: boolean) {
  if (browserOnly) sessionStorage.setItem("uta:legacy-mode", "true");
  else sessionStorage.removeItem("uta:legacy-mode");
  location.reload();
}

async function request(input: object, bucket?: Bucket, signal?: AbortSignal) {
  const response = await fetch("/api/storage", {
    method: "POST",
    signal,
    redirect: "error",
    cache: "no-store",
    headers: {
      "X-Uta-Local": "1",
      "Content-Type": bucket ? "application/octet-stream" : "application/json",
      ...(bucket ? { "X-Uta-Bucket": bucket } : {}),
    },
    body: bucket ? (input as Blob) : JSON.stringify({ ...input, epoch }),
  });
  if (response.status === 409) throw new LibraryConflict();
  if (!response.ok) throw Error("本机数据库操作失败。");
  return response;
}
export async function rpc<T>(input: object, signal?: AbortSignal): Promise<T> {
  return (await request(input, undefined, signal)).json();
}

// Only explicit file slots are decoded. Never interpret strings from lyrics as file paths.
async function encode(
  bucket: Bucket,
  id: string,
  value: unknown,
): Promise<Item> {
  const parts: Blob[] = [];
  const json = JSON.stringify(value, (_, v) => {
    if (!(v instanceof Blob)) return v;
    return { __utaFile: parts.push(v) - 1 };
  });
  const files: Attachment[] = [];
  for (const blob of parts) {
    const { id, sha256 } = await (await request(blob, bucket)).json();
    files.push({
      id,
      sha256,
      size: blob.size,
      type: blob.type,
      name: blob instanceof File ? blob.name : undefined,
    });
  }
  return { id, value: JSON.parse(json), files };
}
async function decode<T>(bucket: Bucket, item: Item): Promise<T> {
  const files: Blob[] = [];
  for (const f of item.files) {
    const blob = await (await request({ op: "file", bucket, id: f.id })).blob();
    if (blob.size !== f.size) throw Error("附件不完整");
    files.push(
      f.name !== undefined
        ? new File([blob], f.name, { type: f.type })
        : blob.slice(0, blob.size, f.type),
    );
  }
  return JSON.parse(JSON.stringify(item.value), (_, v) =>
    v &&
    typeof v === "object" &&
    Object.hasOwn(v, "__utaFile") &&
    Number.isInteger(v.__utaFile)
      ? files[v.__utaFile]
      : v,
  );
}
export async function readItem<T>(bucket: Bucket, id: string) {
  const item = await rpc<Item | null>({ op: "get", bucket, id });
  return item ? decode<T>(bucket, item) : undefined;
}
export async function previewSnapshot(day: string) {
  const saved = await rpc<{ songs: Song[]; media: Item[]; recordings: Item[] }>(
    { op: "preview", day },
  );
  const songs = validate({ version: 1, songs: saved.songs });
  const media = [];
  const takes = [];
  for (const item of saved.media) {
    const file = await decode<File>("media", item);
    if (!(file instanceof File)) throw Error("媒体文件不完整");
    media.push({ key: item.id, file });
  }
  for (const item of saved.recordings) {
    const take = await decode<Take>("recordings", item);
    if (!(take.audio instanceof Blob)) throw Error("录音不完整");
    takes.push(take);
  }
  return { songs, media, takes, settings: {} };
}
export async function diskTakes(version?: string) {
  const items = await rpc<Item[]>({
    op: "list",
    bucket: "recordings",
    version,
  });
  const results: Take[] = [];
  for (const item of items)
    results.push(await decode<Take>("recordings", item));
  return results.sort((a, b) => b.created - a.created);
}
async function batch(bucket: Bucket, rows: [string, unknown][]) {
  const items: Item[] = [];
  for (const [id, value] of rows) items.push(await encode(bucket, id, value));
  return items;
}
export async function writeItems(
  bucket: Bucket,
  rows: [string, unknown][],
  onlyNew = false,
) {
  return rpc<number>({
    op: "put",
    bucket,
    items: await batch(bucket, rows),
    onlyNew,
  });
}
export function supportsDisk() {
  return (
    typeof location !== "undefined" &&
    /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(location.origin)
  );
}
export async function connect() {
  if (!supportsDisk()) return false;
  const status = await rpc<{ active: boolean; epoch?: string }>({
    op: "status",
  });
  epoch = status.epoch;
  initialized = status.active;
  disk = initialized;
  try {
    if (sessionStorage.getItem("uta:legacy-mode") === "true") disk = false;
  } catch {}
  if (disk)
    void rpc({ op: "backup" }).catch(() => console.warn("SQLite 快照创建失败"));
  return disk;
}
export async function diskLoad(): Promise<Snapshot> {
  const { songs, revisions } = await rpc<{
    songs: Song[];
    revisions: [string, number][];
  }>({ op: "load" });
  return {
    songs: validate({ version: 1, songs }),
    revisions: new Map(revisions),
  };
}
export async function diskCommit(changes: Changes, pending: Map<string, File>) {
  const attachments: [string, File][] = [];
  for (const { song } of changes.songs)
    for (const v of song.versions) {
      const file = pending.get(v.key);
      if (file) attachments.push([v.key, file]);
    }
  await rpc({
    op: "commit",
    changes,
    media: await batch("media", attachments),
  });
  for (const [id] of attachments) pending.delete(id);
}
export async function migrate(
  songs: Song[],
  media: { key: string; file: File }[],
  takes: Take[],
  models: (Saved & { name: string })[],
  progress: (s: string) => void,
) {
  if ((await rpc<{ active: boolean }>({ op: "status" })).active)
    throw Error("已有共享曲库，请刷新后通过 ZIP 合并。");
  const changes = changesSince(
    { songs: [], revisions: new Map() },
    songs,
    new Set(),
  );
  progress("正在复制本地媒体…");
  const mediaItems = await batch(
    "media",
    media.map((m) => [m.key, m.file]),
  );
  progress("正在复制录音…");
  const takeItems = await batch(
    "recordings",
    takes.map((t) => [t.id, t]),
  );
  progress("正在复制伴侣模型…");
  const modelItems = await batch(
    "models",
    models.map((m) => [m.id, m]),
  );
  progress("正在写入并核对 SQLite…");
  await rpc({
    op: "init",
    changes,
    media: mediaItems,
    takes: takeItems,
    models: modelItems,
  });
  const result = await diskLoad();
  if (result.songs.length !== songs.length) throw Error("请刷新检查曲库。");
}
