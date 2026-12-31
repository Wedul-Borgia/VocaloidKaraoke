import { DatabaseSync } from "node:sqlite";
import {
  createReadStream,
  existsSync,
  mkdirSync,
  readdirSync,
  unlinkSync,
  statSync,
  lstatSync,
  renameSync,
} from "node:fs";
import { join } from "node:path";
import { createHash, randomUUID } from "node:crypto";

const buckets = ["media", "recordings", "models"];
const conflict = () => {
  throw Error("conflict");
};
function check(value) {
  if (!value) throw Error("input");
}
const fileId = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
export function asset(root, bucket, id) {
  check(buckets.includes(bucket) && typeof id === "string" && fileId.test(id));
  return join(root, bucket, "uta-" + id + ".blob");
}

function* managedFiles(root, bucket) {
  const dir = join(root, bucket);
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (
      !entry.isFile() ||
      !entry.name.startsWith("uta-") ||
      !entry.name.endsWith(".blob")
    )
      continue;
    const id = entry.name.slice(4, -5);
    if (fileId.test(id)) yield asset(root, bucket, id);
  }
}

async function verifyContents(report, jobs, signal) {
  const results = new Map();
  let verified = 0;
  const skipped = [];
  for (const { path, part, issue, label, bucket } of jobs) {
    signal?.throwIfAborted();
    if (!part.sha256) {
      skipped.push({ label, bucket, file: part.name });
      continue;
    }
    if (!results.has(path)) {
      try {
        const hash = createHash("sha256");
        for await (const chunk of createReadStream(path, { signal }))
          hash.update(chunk);
        results.set(path, hash.digest("hex"));
      } catch {
        signal?.throwIfAborted();
        results.set(path, null);
      }
    }
    const actual = results.get(path);
    if (!actual) issue("无法读取", part.name);
    else if (actual !== part.sha256) issue("内容校验不符", part.name);
    else verified++;
  }
  return { ...report, verified, skipped };
}

function inspectStorage(root, db, archives, jobs) {
  const problems = [];
  const names = new Map();
  const missing = new Set();
  for (const row of db.prepare("SELECT body FROM songs").iterate()) {
    const song = JSON.parse(row.body);
    for (const v of song.versions) {
      names.set(v.key, [song.name, v.label].filter(Boolean).join(" · "));
      if (v.key.startsWith("local:")) missing.add(v.key);
    }
  }
  const groups = buckets.map((bucket) => {
    const active = new Set();
    let size = 0,
      current = 0,
      files = 0,
      records = 0;
    for (const row of db
      .prepare("SELECT id,body FROM assets WHERE bucket=?")
      .iterate(bucket)) {
      const { files: parts, value } = JSON.parse(row.body);
      records++;
      if (bucket === "media") missing.delete(row.id);
      const label =
        bucket === "media"
          ? names.get(row.id)
          : bucket === "models"
            ? value.name
            : [names.get(value.version), value.title || value.label]
                .filter(Boolean)
                .join(" · ");
      const issue = (reason, file) =>
        problems.push({ bucket, label: label || row.id, reason, file });
      if (!parts.length) issue("没有附件记录");
      for (const part of parts) {
        const path = asset(root, bucket, part.id);
        active.add(path);
        try {
          const info = lstatSync(path, { throwIfNoEntry: false });
          if (!info) issue("文件缺失", part.name);
          else if (!info.isFile()) issue("文件类型异常", part.name);
          else if (info.size !== part.size) issue("大小不符", part.name);
          else
            jobs?.push({ path, part, issue, label: label || row.id, bucket });
        } catch {
          issue("无法读取", part.name);
        }
      }
    }
    for (const path of managedFiles(root, bucket)) {
      const info = lstatSync(path, { throwIfNoEntry: false });
      if (!info?.isFile()) continue;
      files++;
      size += info.size;
      if (active.has(path)) current += info.size;
    }
    return { bucket, records, files, size, current };
  });
  for (const key of missing)
    problems.push({
      bucket: "media",
      label: names.get(key),
      reason: "尚未关联本地文件",
    });
  const databaseBytes = statSync(join(root, "database.sqlite")).size;
  const backupBytes = archives.reduce(
    (sum, name) => sum + statSync(join(root, "backups", name)).size,
    0,
  );
  return {
    groups,
    problems,
    databaseBytes,
    backupBytes,
    backups: archives.length,
  };
}

function collectUnused(root, live, archives) {
  const keep = new Set();
  function scan(conn) {
    for (const { bucket, body } of conn
      .prepare("SELECT bucket,body FROM assets")
      .iterate()) {
      for (const f of JSON.parse(body).files)
        keep.add(asset(root, bucket, f.id));
    }
  }
  scan(live);
  for (const name of archives) {
    const copy = new DatabaseSync(join(root, "backups", name), {
      readOnly: true,
    });
    try {
      scan(copy);
    } finally {
      copy.close();
    }
  }
  const cutoff = Date.now() - 86400000;
  for (const bucket of buckets) {
    for (const path of managedFiles(root, bucket)) {
      if (!keep.has(path) && statSync(path).mtimeMs < cutoff) unlinkSync(path);
    }
  }
}

export const schema = `
      CREATE TABLE IF NOT EXISTS songs(id TEXT PRIMARY KEY, revision INTEGER, ordinal INTEGER, body TEXT);
      CREATE TABLE IF NOT EXISTS progress(key TEXT PRIMARY KEY, song TEXT, body TEXT);
      CREATE TABLE IF NOT EXISTS assets(bucket TEXT,id TEXT,body TEXT,PRIMARY KEY(bucket,id));
      CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY,value TEXT);
    `;
export function database(root, input, validate, signal) {
  const file = join(root, "database.sqlite");
  const { op } = input;
  if (!existsSync(file) && op === "status") return { active: false };
  if (op === "init") {
    for (const name of [...buckets, "backups"])
      mkdirSync(join(root, name), { recursive: true });
  } else check(existsSync(file));
  const db = new DatabaseSync(file);
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const rows = (sql, ...args) => db.prepare(sql).all(...args);
  try {
    db.exec("PRAGMA busy_timeout=5000");
    if (op === "init") db.exec(schema);
    const active = !!get("SELECT 1 FROM meta WHERE key='active'");
    const epoch = () => get("SELECT value FROM meta WHERE key='epoch'")?.value;
    if (op === "status") return { active, epoch: epoch() };
    function beginWrite() {
      db.exec("BEGIN IMMEDIATE");
      if (epoch() !== input.epoch) conflict();
      run("INSERT OR REPLACE INTO meta VALUES('stamp',?)", randomUUID());
    }
    if (op !== "init") check(active);
    function snapshot(source = db) {
      const rows = (sql) => source.prepare(sql).all();
      const versions = new Map(
        rows("SELECT key,body FROM progress").map((r) => [
          r.key,
          JSON.parse(r.body),
        ]),
      );
      const revisions = [];
      const songs = rows("SELECT * FROM songs ORDER BY ordinal").map((row) => {
        revisions.push([row.id, row.revision]);
        const song = JSON.parse(row.body);
        for (const v of song.versions) {
          const p = versions.get(v.key);
          check(p?.songId === song.id);
          v.pos = p.pos;
          v.visited = p.visited;
          v.practiceMs = p.practiceMs;
        }
        return song;
      });
      return { songs, revisions };
    }
    const record = (bucket, id) => {
      const row = get(
        "SELECT body FROM assets WHERE bucket=? AND id=?",
        bucket,
        id,
      );
      return row ? JSON.parse(row.body) : null;
    };
    function put(bucket, item) {
      check(buckets.includes(bucket) && typeof item.id === "string" && item.id);
      for (const f of item.files)
        check(statSync(asset(root, bucket, f.id)).size === f.size);
      if (bucket === "media")
        check(
          item.id.startsWith("local:") &&
            get("SELECT 1 FROM progress WHERE key=?", item.id),
        );
      if (bucket === "recordings")
        check(
          item.value.id === item.id &&
            typeof item.value.version === "string" &&
            Array.isArray(item.value.marks),
        );
      run(
        "INSERT OR REPLACE INTO assets VALUES(?,?,?)",
        bucket,
        item.id,
        JSON.stringify(item),
      );
    }
    const { bucket, id } = input;
    if (op === "inventory") {
      const media = [],
        takes = [];
      for (const row of db
        .prepare(
          "SELECT bucket,id,body FROM assets WHERE bucket IN ('media','recordings')",
        )
        .iterate()) {
        const { files, value } = JSON.parse(row.body);
        const file = files[0];
        check(
          files.length === 1 &&
            statSync(asset(root, row.bucket, file.id)).size === file.size,
        );
        if (row.bucket === "media")
          media.push({ key: row.id, file: { size: file.size } });
        else
          takes.push({
            id: row.id,
            title: value.title,
            label: value.label,
            created: value.created,
            audio: { size: file.size },
          });
      }
      takes.sort((a, b) => b.created - a.created);
      return { media, takes };
    }
    if (op === "list") {
      check(buckets.includes(bucket));
      return rows("SELECT body FROM assets WHERE bucket=?", bucket)
        .map((r) => JSON.parse(r.body))
        .filter((r) => !input.version || r.value.version === input.version)
        .map((r) =>
          bucket === "models" ? { id: r.id, name: r.value.name } : r,
        );
    }
    if (op === "get") return record(bucket, id);
    if (op === "load") {
      db.exec("BEGIN");
      const result = snapshot();
      db.exec("COMMIT");
      return result;
    }
    const folder = join(root, "backups");
    const archives = () =>
      readdirSync(folder, { withFileTypes: true })
        .filter(
          (entry) =>
            entry.isFile() && /^\d{4}-\d\d-\d\d\.sqlite$/.test(entry.name),
        )
        .map((entry) => entry.name)
        .sort();
    if (op === "inspect") {
      db.exec("BEGIN");
      const jobs = input.deep === true ? [] : undefined;
      const report = inspectStorage(root, db, archives(), jobs);
      db.exec("COMMIT");
      return jobs ? verifyContents(report, jobs, signal) : report;
    }
    if (op === "history")
      return archives()
        .reverse()
        .map((name) => name.slice(0, 10));
    if (["preview", "modelHistory", "restoreModels"].includes(op)) {
      check(
        typeof input.day === "string" &&
          archives().includes(input.day + ".sqlite"),
      );
      const copy = new DatabaseSync(join(folder, input.day + ".sqlite"), {
        readOnly: true,
      });
      try {
        check(copy.prepare("PRAGMA quick_check").get().quick_check === "ok");
        if (op !== "preview") {
          const restore = op === "restoreModels";
          const selected = new Set(restore ? input.ids : []);
          if (restore) {
            check(Array.isArray(input.ids) && selected.size > 0);
            beginWrite();
          }
          const models = [];
          for (const row of copy
            .prepare("SELECT id,body FROM assets WHERE bucket='models'")
            .iterate()) {
            if (restore && !selected.delete(row.id)) continue;
            const item = JSON.parse(row.body);
            check(
              item.id === row.id &&
                item.value.id === row.id &&
                typeof item.value.name === "string",
            );
            const exists = !!record("models", row.id);
            if (restore && exists) continue;
            let available = true;
            let size = 0;
            for (const f of item.files) {
              const file = statSync(asset(root, "models", f.id), {
                throwIfNoEntry: false,
              });
              if (!file?.isFile() || file.size !== f.size) available = false;
              size += f.size;
            }
            if (restore) {
              check(available);
              put("models", item);
            }
            models.push({
              id: item.id,
              name: item.value.name,
              size,
              exists,
              available,
            });
          }
          if (restore) {
            check(selected.size === 0);
            db.exec("COMMIT");
            return models.length;
          }
          return models;
        }
        const { songs } = snapshot(copy);
        validate({ version: 1, songs });
        const items = { media: [], recordings: [] };
        for (const { bucket, body } of copy
          .prepare(
            "SELECT bucket,body FROM assets WHERE bucket IN ('media','recordings')",
          )
          .iterate()) {
          const item = JSON.parse(body);
          for (const f of item.files)
            check(statSync(asset(root, bucket, f.id)).size === f.size);
          items[bucket].push(item);
        }
        return { songs, ...items };
      } finally {
        copy.close();
      }
    }
    if (op === "backup") {
      const day = new Date().toISOString().slice(0, 10);
      const target = join(folder, day + ".sqlite");
      if (!existsSync(target)) {
        const temp = target + "." + randomUUID();
        db.prepare("VACUUM INTO ?").run(temp);
        renameSync(temp, target);
        const files = archives();
        for (const old of files.slice(0, -7)) unlinkSync(join(folder, old));
        db.exec("BEGIN IMMEDIATE");
        collectUnused(root, db, files.slice(-7));
        db.exec("COMMIT");
      }
      return { day };
    }
    beginWrite();
    let result = true;
    if (op === "init" || op === "commit") {
      const init = op === "init";
      if (init && get("SELECT 1 FROM meta WHERE key='active'")) conflict();
      const changes = input.changes;
      const writes = changes.songs;
      const reset = new Set();
      if (changes.order) {
        const current = rows("SELECT id FROM songs ORDER BY ordinal").map(
          (r) => r.id,
        );
        const { before, after } = changes.order;
        if (JSON.stringify(current) !== JSON.stringify(before)) conflict();
        check(
          Array.isArray(after) &&
            new Set(after).size === after.length &&
            current.every((id) => after.includes(id)),
        );
      }
      for (const { song, expected, resetProgress } of writes) {
        const prev = get(
          "SELECT revision,ordinal,body FROM songs WHERE id=?",
          song.id,
        );
        if ((prev?.revision ?? 0) !== expected) conflict();
        if (resetProgress) reset.add(song.id);
        if (prev)
          for (const old of JSON.parse(prev.body).versions) {
            if (!song.versions.some((v) => v.key === old.key)) {
              run("DELETE FROM progress WHERE key=?", old.key);
              run("DELETE FROM assets WHERE bucket='media' AND id=?", old.key);
            }
          }
        run(
          "INSERT OR REPLACE INTO songs VALUES(?,?,?,?)",
          song.id,
          expected + 1,
          prev?.ordinal ?? 0,
          JSON.stringify(song),
        );
      }
      if (changes.order) {
        const { after } = changes.order;
        check(after.length === get("SELECT count(*) AS n FROM songs").n);
        after.forEach((id, i) =>
          check(
            run("UPDATE songs SET ordinal=? WHERE id=?", i, id).changes === 1,
          ),
        );
      }
      for (const p of changes.progress) {
        check(
          Number.isSafeInteger(p.pos) &&
            p.pos >= 0 &&
            Number.isSafeInteger(p.visited) &&
            p.visited >= 0,
        );
        const row = get("SELECT song,body FROM progress WHERE key=?", p.key);
        if (row && row.song !== p.songId) conflict();
        if (
          !row &&
          !writes.some(
            (w) =>
              w.song.id === p.songId &&
              w.song.versions.some((v) => v.key === p.key),
          )
        )
          conflict();
        const old =
          row && !reset.has(p.songId) ? JSON.parse(row.body) : undefined;
        const next = old && old.visited > p.visited ? old : p;
        if (old?.practiceMs || p.practiceMs) {
          const ms = { ...old?.practiceMs };
          for (const [day, n] of Object.entries(p.practiceMs ?? {})) {
            check(
              /^(0|[1-9]\d{0,7})$/.test(day) &&
                Number.isSafeInteger(n) &&
                n >= 0 &&
                n <= 90000000,
            );
            ms[day] = Math.max(n, ms[day] ?? 0);
          }
          next.practiceMs = ms;
        }
        run(
          "INSERT OR REPLACE INTO progress VALUES(?,?,?)",
          p.key,
          p.songId,
          JSON.stringify(next),
        );
      }
      if (init || writes.length) {
        const { songs } = snapshot();
        check(songs.length);
        validate({ version: 1, songs });
      }
      for (const item of input.media ?? []) put("media", item);
      if (init) {
        for (const item of input.takes) put("recordings", item);
        for (const item of input.models) put("models", item);
        run("INSERT INTO meta VALUES('active','1')");
      }
    } else if (op === "put") {
      result = 0;
      for (const item of input.items) {
        if (input.onlyNew && record(bucket, item.id)) continue;
        if (
          bucket === "media" &&
          input.onlyNew &&
          !get("SELECT 1 FROM progress WHERE key=?", item.id)
        )
          continue;
        if (bucket === "recordings" && item.value.best) {
          const t = item.value;
          for (const old of rows(
            "SELECT body FROM assets WHERE bucket='recordings'",
          ).map((r) => JSON.parse(r.body))) {
            const v = old.value;
            if (
              v.best &&
              v.id !== t.id &&
              v.version === t.version &&
              v.range.a === t.range.a &&
              v.range.b === t.range.b
            ) {
              if (input.onlyNew) t.best = false;
              else {
                v.best = false;
                put(bucket, old);
              }
            }
          }
        }
        put(bucket, item);
        result++;
      }
    } else if (op === "patch") {
      check(["recordings", "models"].includes(bucket));
      for (const key of input.ids) {
        const item = record(bucket, key);
        if (!item) conflict();
        if (!input.patch)
          run("DELETE FROM assets WHERE bucket=? AND id=?", bucket, key);
        else {
          const allowed =
            bucket === "models"
              ? ["name"]
              : ["title", "note", "favorite", "best"];
          for (const [name, value] of Object.entries(input.patch)) {
            check(
              allowed.includes(name) &&
                typeof value ===
                  (["best", "favorite"].includes(name) ? "boolean" : "string"),
            );
            item.value[name] = value;
          }
          if (bucket === "recordings" && input.patch.best) {
            const t = item.value;
            for (const r of rows(
              "SELECT body FROM assets WHERE bucket='recordings'",
            )) {
              const old = JSON.parse(r.body),
                v = old.value;
              if (
                v.best &&
                v.id !== t.id &&
                v.version === t.version &&
                v.range.a === t.range.a &&
                v.range.b === t.range.b
              ) {
                v.best = false;
                put(bucket, old);
              }
            }
          }
          put(bucket, item);
        }
      }
    } else throw Error("input");
    db.exec("COMMIT");
    return result;
  } catch (error) {
    if (db.isTransaction) db.exec("ROLLBACK");
    throw error;
  } finally {
    db.close();
  }
}
