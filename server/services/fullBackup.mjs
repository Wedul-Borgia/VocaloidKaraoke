import { DatabaseSync } from "node:sqlite";
import { randomUUID, createHash } from "node:crypto";
import { createReadStream, existsSync, constants } from "node:fs";
import {
  copyFile,
  lstat,
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  unlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { asset, schema } from "./database.mjs";

const folders = ["media", "recordings", "models"];
const validId = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
function check(ok) {
  if (!ok) throw Error("invalid backup");
}
function conflict() {
  throw Error("conflict");
}
function meta(db, key) {
  return db.prepare("SELECT value FROM meta WHERE key=?").get(key)?.value;
}
function current(db) {
  return meta(db, "stamp") ?? (meta(db, "active") ? "original" : "empty");
}
async function digest(path, signal) {
  check((await lstat(path)).isFile());
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path, { signal }))
    hash.update(chunk);
  return hash.digest("hex");
}
async function layout(path) {
  for (const dir of folders) {
    const target = join(path, dir);
    await mkdir(target, { recursive: true });
    check((await lstat(target)).isDirectory());
  }
}
async function manifest(base, id) {
  check(typeof id === "string" && validId.test(id));
  const dir = join(base, id);
  check((await lstat(dir)).isDirectory());
  const path = join(dir, "manifest.json");
  check((await lstat(path)).isFile());
  const info = JSON.parse(await readFile(path, "utf8"));
  check(
    info.version === 1 &&
      info.id === id &&
      typeof info.created === "string" &&
      Number.isFinite(Date.parse(info.created)) &&
      ["songs", "media", "recordings", "models", "size", "damaged"].every(
        (key) => Number.isSafeInteger(info[key]) && info[key] >= 0,
      ) &&
      typeof info.sha256 === "string" &&
      /^[a-f0-9]{64}$/.test(info.sha256),
  );
  return info;
}

async function save(
  root,
  base,
  live,
  signal,
  safety = false,
  automatic = false,
) {
  const id = randomUUID();
  const dir = join(base, ".pending-" + id);
  await mkdir(dir);
  try {
    await layout(dir);
    const path = join(dir, "database.sqlite");
    live.prepare("VACUUM INTO ?").run(path);
    const db = new DatabaseSync(path);
    const info = {
      version: 1,
      id,
      created: new Date().toISOString(),
      safety,
      automatic,
      damaged: 0,
      songs: 0,
      media: 0,
      recordings: 0,
      models: 0,
      size: 0,
    };
    try {
      check(db.prepare("PRAGMA quick_check").get().quick_check === "ok");
      info.songs = db.prepare("SELECT count(*) AS n FROM songs").get().n;
      const copied = new Map();
      const rows = db.prepare("SELECT bucket,id,body FROM assets").all();
      db.exec("BEGIN");
      for (const row of rows) {
        const item = JSON.parse(row.body);
        check(folders.includes(row.bucket) && item.id === row.id);
        info[row.bucket]++;
        for (const part of item.files) {
          signal?.throwIfAborted();
          const from = asset(root, row.bucket, part.id);
          const to = asset(dir, row.bucket, part.id);
          if (!copied.has(from)) {
            let file;
            try {
              file = await lstat(from);
            } catch (e) {
              if (e.code !== "ENOENT") throw e;
            }
            if (!file?.isFile()) {
              if (!safety) throw Error("missing");
              info.damaged++;
              continue;
            }
            await copyFile(from, to, constants.COPYFILE_EXCL);
            copied.set(from, {
              size: (await lstat(to)).size,
              sha256: await digest(to, signal),
            });
            info.size += copied.get(from).size;
          }
          const copy = copied.get(from);
          if (
            copy.size !== part.size ||
            (part.sha256 && part.sha256 !== copy.sha256)
          ) {
            if (!safety) throw Error("damaged");
            info.damaged++;
          }
          part.sha256 ??= copy.sha256;
        }
        db.prepare("UPDATE assets SET body=? WHERE bucket=? AND id=?").run(
          JSON.stringify(item),
          row.bucket,
          row.id,
        );
      }
      db.exec("COMMIT");
    } finally {
      db.close();
    }
    info.sha256 = await digest(path, signal);
    info.size += (await lstat(path)).size;
    await writeFile(join(dir, "manifest.json"), JSON.stringify(info));
    await rename(dir, join(base, id));
    return info;
  } catch (error) {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
}

async function readBackup(base, input, validate, signal) {
  const { id } = input;
  const info = await manifest(base, id);
  const dir = join(base, id);
  const path = join(dir, "database.sqlite");
  check(
    input.sha256 === info.sha256 &&
      (await digest(path, signal)) === info.sha256,
  );
  const source = new DatabaseSync(path, { readOnly: true });
  try {
    check(
      source.prepare("PRAGMA quick_check").get().quick_check === "ok" &&
        meta(source, "active"),
    );
    const songs = source
      .prepare("SELECT id,revision,ordinal,body FROM songs")
      .all();
    const progress = source.prepare("SELECT key,song,body FROM progress").all();
    const assets = source.prepare("SELECT bucket,id,body FROM assets").all();
    check(songs.length);
    const positions = new Map(progress.map((p) => [p.key, JSON.parse(p.body)]));
    validate({
      version: 1,
      songs: songs.map((row) => {
        const song = JSON.parse(row.body);
        check(song.id === row.id);
        for (const v of song.versions) {
          const p = positions.get(v.key);
          check(p?.songId === row.id);
          v.pos = p.pos;
          v.visited = p.visited;
          v.practiceMs = p.practiceMs;
        }
        return song;
      }),
    });
    check(info.songs === songs.length);
    for (const bucket of folders)
      check(
        info[bucket] === assets.filter((row) => row.bucket === bucket).length,
      );
    const sizes = new Map();
    for (const row of assets) {
      const item = JSON.parse(row.body);
      check(
        folders.includes(row.bucket) &&
          item.id === row.id &&
          Array.isArray(item.files) &&
          item.files.length > 0,
      );
      for (const f of item.files) {
        const pathKey = asset(dir, row.bucket, f.id);
        sizes.set(pathKey, f.size);
        check(f.name === undefined || typeof f.name === "string");
        check(
          Number.isSafeInteger(f.size) &&
            f.size > 0 &&
            (/^[a-f0-9]{64}$/.test(f.sha256) || info.damaged > 0),
        );
      }
    }
    if (!info.damaged)
      check(
        info.size ===
          [...sizes.values()].reduce(
            (sum, size) => sum + size,
            (await lstat(path)).size,
          ),
      );
    return { dir, info, songs, progress, assets };
  } finally {
    source.close();
  }
}

async function verifyBackup(base, input, validate, signal) {
  const { dir, info, songs, assets } = await readBackup(
    base,
    input,
    validate,
    signal,
  );
  const names = new Map();
  for (const row of songs) {
    const song = JSON.parse(row.body);
    for (const version of song.versions)
      names.set(
        version.key,
        [song.name, version.label].filter(Boolean).join(" · "),
      );
  }
  const issues = [];
  const checked = new Map();
  const unavailable = new Set();
  for (const bucket of folders) {
    if (!(await lstat(join(dir, bucket)).catch(() => null))?.isDirectory()) {
      unavailable.add(bucket);
      issues.push({ bucket, reason: "目录缺失或不可访问" });
    }
  }
  let verified = 0;
  for (const { bucket, body, id } of assets) {
    const { files, value } = JSON.parse(body);
    const label = String(
      (bucket === "media"
        ? names.get(id)
        : bucket === "models"
          ? value.name
          : value.title || value.label) || id,
    );
    for (const part of files) {
      signal?.throwIfAborted();
      const path = asset(dir, bucket, part.id);
      if (!checked.has(path)) {
        let result;
        try {
          if (unavailable.has(bucket)) result = { reason: "无法访问附件目录" };
          else {
            const stat = await lstat(path);
            result = stat.isFile()
              ? { size: stat.size, sha256: await digest(path, signal) }
              : { reason: "文件类型异常" };
          }
        } catch (e) {
          signal?.throwIfAborted();
          result = {
            reason: e.code === "ENOENT" ? "文件缺失" : "文件无法读取",
          };
        }
        checked.set(path, result);
      }
      const actual = checked.get(path);
      const reason =
        actual.reason ||
        (actual.size !== part.size
          ? "大小不符"
          : actual.sha256 !== part.sha256
            ? "内容校验不符"
            : "");
      if (reason)
        issues.push({
          bucket,
          label,
          file: part.name || "uta-" + part.id + ".blob",
          reason,
        });
      else verified++;
    }
  }
  if (info.damaged)
    issues.push({ reason: "创建副本时已有附件异常，无法整库恢复" });
  return { verified, issues };
}

async function restore(root, base, live, input, validate, signal) {
  const { stamp } = input;
  if (current(live) !== stamp || meta(live, "epoch") !== input.epoch)
    conflict();
  const { dir, info, songs, progress, assets } = await readBackup(
    base,
    input,
    validate,
    signal,
  );
  check(!info.damaged);
  for (const bucket of folders)
    check((await lstat(join(dir, bucket))).isDirectory());
  const staged = new Map();
  let committed = false;
  try {
    await layout(root);
    await mkdir(join(root, "backups"), { recursive: true });
    for (const row of assets) {
      const item = JSON.parse(row.body);
      check(folders.includes(row.bucket) && item.id === row.id);
      for (const part of item.files) {
        signal?.throwIfAborted();
        const from = asset(dir, row.bucket, part.id);
        if (!staged.has(from)) {
          const fresh = randomUUID();
          const to = asset(root, row.bucket, fresh);
          check((await lstat(from)).isFile());
          await copyFile(from, to, constants.COPYFILE_EXCL);
          staged.set(from, { id: fresh, path: to });
          Object.assign(staged.get(from), {
            size: (await lstat(to)).size,
            sha256: await digest(to, signal),
          });
        }
        const copy = staged.get(from);
        check(copy.size === part.size && copy.sha256 === part.sha256);
        part.id = copy.id;
      }
      row.body = JSON.stringify(item);
    }
    // Preserve the previous library, including all readable files, before switching.
    if (current(live) !== stamp) conflict();
    if (meta(live, "active")) await save(root, base, live, signal, true);
    signal?.throwIfAborted();
    live.exec("BEGIN IMMEDIATE");
    if (current(live) !== stamp) conflict();
    live.exec("DELETE FROM assets;DELETE FROM progress;DELETE FROM songs;");
    const insertSong = live.prepare("INSERT INTO songs VALUES(?,?,?,?)");
    const insertProgress = live.prepare("INSERT INTO progress VALUES(?,?,?)");
    const insertAsset = live.prepare("INSERT INTO assets VALUES(?,?,?)");
    for (const r of songs) insertSong.run(r.id, r.revision, r.ordinal, r.body);
    for (const r of progress) insertProgress.run(r.key, r.song, r.body);
    for (const r of assets) insertAsset.run(r.bucket, r.id, r.body);
    live
      .prepare(
        "INSERT OR REPLACE INTO meta VALUES('active','1'),('stamp',?),('epoch',?)",
      )
      .run(randomUUID(), randomUUID());
    live.exec("COMMIT");
    committed = true;
    return true;
  } finally {
    if (live.isTransaction) live.exec("ROLLBACK");
    if (!committed)
      for (const file of staged.values())
        await unlink(file.path).catch(() => {});
  }
}

export async function scheduledCopy(root, live) {
  const base = join(root, "full-backups");
  await mkdir(base, { recursive: true });
  check((await lstat(base)).isDirectory());
  return save(root, base, live, undefined, false, true);
}

// The scheduler keeps a private list of IDs it created. Never prune by date or folder name alone.
export async function pruneCopy(root, { id, sha256 }) {
  const base = join(root, "full-backups");
  check((await lstat(base)).isDirectory());
  const info = await manifest(base, id);
  check(
    info.automatic === true &&
      !info.safety &&
      !info.damaged &&
      info.sha256 === sha256,
  );
  const dir = join(base, id);
  const file = join(dir, "database.sqlite");
  check((await digest(file)) === sha256);
  const expected = new Set();
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    for (const row of db.prepare("SELECT bucket,body FROM assets").iterate()) {
      for (const part of JSON.parse(row.body).files)
        expected.add(asset(dir, row.bucket, part.id));
    }
  } finally {
    db.close();
  }
  const entries = await readdir(dir);
  check(
    entries.length === folders.length + 2 &&
      entries.every((name) =>
        [...folders, "database.sqlite", "manifest.json"].includes(name),
      ),
  );
  for (const folder of folders) {
    const path = join(dir, folder);
    check((await lstat(path)).isDirectory());
    for (const entry of await readdir(path, { withFileTypes: true })) {
      check(entry.isFile() && expected.delete(join(path, entry.name)));
    }
  }
  check(!expected.size);
  const retired = join(base, ".expired-" + randomUUID());
  await rename(dir, retired);
  await rm(retired, { recursive: true, force: true });
}

export async function fullBackup(root, input, validate, signal) {
  const base = join(root, "full-backups");
  const path = join(root, "database.sqlite");
  if (input.op === "fullList" && !existsSync(base))
    return { items: [], stamp: "empty" };
  if (input.op === "fullRestore") await mkdir(root, { recursive: true });
  if (input.op === "fullCreate") await mkdir(base, { recursive: true });
  check((await lstat(base)).isDirectory());
  if (input.op === "fullVerify")
    return verifyBackup(base, input, validate, signal);
  if (input.op === "fullList") {
    const items = [];
    for (const id of await readdir(base)) {
      if (!validId.test(id)) continue;
      try {
        items.push(await manifest(base, id));
      } catch {
        items.push({ id, invalid: true, created: "" });
      }
    }
    items.sort((a, b) => b.created.localeCompare(a.created));
    if (!existsSync(path)) return { items, stamp: "empty" };
    const live = new DatabaseSync(path, { readOnly: true });
    try {
      return { items, stamp: current(live) };
    } finally {
      live.close();
    }
  }
  check(input.op === "fullRestore" || existsSync(path));
  const db = new DatabaseSync(path);
  try {
    db.exec("PRAGMA busy_timeout=5000");
    if (input.op === "fullRestore") {
      db.exec(schema);
      return await restore(root, base, db, input, validate, signal);
    }
    check(input.op === "fullCreate" && meta(db, "active"));
    return await save(root, base, db, signal);
  } finally {
    db.close();
  }
}
