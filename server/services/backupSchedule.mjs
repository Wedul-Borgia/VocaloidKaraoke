import { DatabaseSync } from "node:sqlite";
import { existsSync, statSync, statfsSync } from "node:fs";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { scheduledCopy, pruneCopy } from "./fullBackup.mjs";

const defaults = {
  frequency: "off",
  hour: 3,
  keep: 3,
  reserve: 5,
  next: null,
  last: null,
  error: null,
  owned: [],
};
function read(db) {
  const row = db.prepare("SELECT value FROM meta WHERE key='schedule'").get();
  return row ? JSON.parse(row.value) : { ...defaults, owned: [] };
}
function write(db, state) {
  db.prepare("INSERT OR REPLACE INTO meta VALUES('schedule',?)").run(
    JSON.stringify(state),
  );
}
function active(db) {
  return (
    db
      .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='meta'")
      .get() && db.prepare("SELECT 1 FROM meta WHERE key='active'").get()
  );
}
function nextDue(state, now) {
  if (state.frequency === "off") return null;
  const date = new Date(now);
  date.setHours(state.hour, 0, 0, 0);
  if (date.getTime() <= now) date.setDate(date.getDate() + 1);
  if (state.frequency === "weekly")
    date.setDate(date.getDate() + ((7 - date.getDay()) % 7));
  return date.getTime();
}
function capacity(root, db, state, stats = statfsSync) {
  const fs = stats(root);
  const free = fs.bavail * fs.bsize;
  const seen = new Set();
  let estimate = statSync(join(root, "database.sqlite")).size;
  for (const row of db.prepare("SELECT bucket,body FROM assets").iterate()) {
    for (const part of JSON.parse(row.body).files) {
      const key = row.bucket + ":" + part.id;
      if (!seen.has(key)) estimate += part.size;
      seen.add(key);
    }
  }
  return { free, estimate, low: free < estimate + state.reserve * 2 ** 30 };
}
export function backupSettings(root, input, now = Date.now()) {
  const path = join(root, "database.sqlite");
  if (!existsSync(path)) throw Error("input");
  const db = new DatabaseSync(path);
  try {
    db.exec("PRAGMA busy_timeout=5000;BEGIN IMMEDIATE");
    if (!active(db)) throw Error("input");
    const state = read(db);
    if (input.op === "scheduleSet") {
      const { frequency, hour, keep, reserve } = input;
      if (
        !["off", "daily", "weekly"].includes(frequency) ||
        !Number.isInteger(hour) ||
        hour < 0 ||
        hour > 23 ||
        ![1, 3, 7, 14].includes(keep) ||
        ![1, 5, 10, 20].includes(reserve)
      )
        throw Error("input");
      if (state.until > now || input.revision !== state.revision)
        throw Error("conflict");
      Object.assign(state, {
        frequency,
        hour,
        keep,
        reserve,
        error: null,
        revision: randomUUID(),
      });
      state.next = nextDue(state, now);
      write(db, state);
    }
    const storage = capacity(root, db, state);
    db.exec("COMMIT");
    const { owned, token, until, ...result } = state;
    return { ...result, ...storage, running: until > now };
  } finally {
    db.close();
  }
}

export async function runDueBackup(root, now = Date.now(), stats = statfsSync) {
  const path = join(root, "database.sqlite");
  if (!existsSync(path)) return;
  const db = new DatabaseSync(path);
  try {
    db.exec("PRAGMA busy_timeout=5000");
    if (!active(db)) return;
    db.exec("BEGIN IMMEDIATE");
    const state = read(db);
    if (
      !state.next ||
      state.frequency === "off" ||
      state.next > now ||
      state.until > now
    )
      return;
    const token = randomUUID();
    state.token = token;
    state.until = now + 6 * 3600000;
    write(db, state);
    db.exec("COMMIT");
    try {
      if (capacity(root, db, state, stats).low) {
        state.error = "space";
      } else {
        const copy = await scheduledCopy(root, db);
        if (read(db).token !== token) return;
        state.owned.unshift({ id: copy.id, sha256: copy.sha256 });
        state.last = now;
        state.error = null;
        const retained = state.owned.slice(0, state.keep);
        for (const old of state.owned.slice(state.keep)) {
          if (!existsSync(join(root, "full-backups", old.id))) continue;
          try {
            await pruneCopy(root, old);
          } catch {
            state.error = "retention";
            retained.push(old);
          }
        }
        state.owned = retained;
      }
    } catch {
      state.error = "failed";
    }
    db.exec("BEGIN IMMEDIATE");
    if (read(db).token !== token) return;
    state.until = null;
    state.token = null;
    state.next = state.last === now ? nextDue(state, now) : now + 3600000;
    write(db, state);
    db.exec("COMMIT");
    return state.error ?? "saved";
  } finally {
    if (db.isTransaction) db.exec("ROLLBACK");
    db.close();
  }
}

export function startScheduler() {
  const root = resolve(process.env.UTA_DATA_DIR || "data");
  const tick = () =>
    runDueBackup(root).catch(() => console.warn("无法检查本机备份计划"));
  clearInterval(globalThis.utaBackupTimer);
  globalThis.utaBackupTimer = setInterval(tick, 60000);
  globalThis.utaBackupTimer.unref();
  void tick();
}
