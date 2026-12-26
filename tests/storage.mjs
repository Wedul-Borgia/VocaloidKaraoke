import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { readFile } from "node:fs/promises";
import { sample } from "../src/domain/model.ts";

const base = process.env.TEST_URL || "http://127.0.0.1:5173/";
const browser = await chromium.launch({ channel: "chrome" });
const legacy = { version: 1, songs: [sample(), sample()] };
const other = legacy.songs[1];
other.id = "other";
other.name = "別の歌";
Object.assign(other.versions[0], {
  key: "BV1B7411m7LV:1",
  url: "https://www.bilibili.com/video/BV1B7411m7LV",
  pos: 998,
  visited: 0,
});
const click = (p, name) =>
  p.getByRole("button", { name, exact: true }).first().click();

async function seed(context, data) {
  const p = await context.newPage();
  await p.route(base + "__fixture", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: "<!doctype html><title>Fixture</title>",
    }),
  );
  await p.goto(base + "__fixture");
  await p.evaluate(
    (data) =>
      new Promise((resolve, reject) => {
        const r = indexedDB.open("uta-note", 1);
        r.onupgradeneeded = () => r.result.createObjectStore("library");
        r.onsuccess = () => {
          window.legacy = r.result;
          const tx = r.result.transaction("library", "readwrite");
          tx.objectStore("library").put(data, "songs");
          tx.oncomplete = () => resolve();
          tx.onabort = () => reject(tx.error);
        };
      }),
    data,
  );
  return p;
}
async function inspect(p) {
  return p.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open("uta-note");
        req.onsuccess = () => {
          const db = req.result,
            tx = db.transaction([...db.objectStoreNames]);
          const old = tx.objectStore("library").get("songs");
          const meta = tx.objectStore("library").get("catalog");
          const songs =
            db.version === 2 ? tx.objectStore("songs").getAll() : null;
          const progress =
            db.version === 2 ? tx.objectStore("progress").getAll() : null;
          tx.oncomplete = () => {
            db.close();
            resolve({
              version: db.version,
              old: old.result,
              meta: meta.result,
              songs: songs?.result,
              progress: progress?.result,
            });
          };
          tx.onabort = () => reject(tx.error);
        };
      }),
  );
}
async function download(p, name) {
  const [file] = await Promise.all([
    p.waitForEvent("download"),
    click(p, name),
  ]);
  return JSON.parse(await readFile(await file.path(), "utf8"));
}
try {
  const context = await browser.newContext();
  context.setDefaultTimeout(8000);
  const holder = await seed(context, legacy);
  const a = await context.newPage();
  await a.addInitScript(() => {
    window.writes = [];
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, ...args) {
      if (window.failWrite && this.name === "library") {
        window.failWrite = false;
        throw new DOMException(
          "simulated storage failure",
          "QuotaExceededError",
        );
      }
      window.writes.push([this.name, value.id ?? value.key ?? args[0]]);
      return original.call(this, value, ...args);
    };
  });
  await a.goto(base);
  await a.getByText(/正在升级本地曲库/).waitFor();
  await holder.close();
  await click(a, "我的曲库");
  const actual = await download(a, "导出曲库");
  const expected = structuredClone(legacy);
  expected.songs[1].versions[0].lyricLeadMs = 0;
  assert.deepEqual(actual, expected);
  const migrated = await inspect(a);
  assert.equal(migrated.version, 2);
  assert.equal(migrated.old, undefined);
  assert.equal(migrated.songs.length, 2);
  assert.equal(migrated.progress.length, 2);
  assert.equal("pos" in migrated.songs[0].versions[0], false);
  const b = await context.newPage();
  await b.goto(base);
  await click(b, "开始练习");
  const c = await context.newPage();
  await c.goto(base);
  await click(c, "我的曲库");
  await click(a, "首页");
  await click(a, "开始练习");
  await a.waitForSelector("audio", { state: "attached" });
  await a.evaluate(() => {
    document.querySelector("audio").currentTime = 4.2;
  });
  await a.waitForFunction(
    () => window.writes.filter(([store]) => store === "progress").length >= 2,
  );
  assert(
    (await a.evaluate(() => window.writes)).every(
      ([store, key]) => store === "progress" && key === "demo",
    ),
  );
  await click(a, "歌曲管理");
  await a.getByLabel("整曲状态").selectOption("能跟唱");
  await a.waitForFunction(() =>
    window.writes.some(([store]) => store === "songs"),
  );
  assert.deepEqual(
    await a.evaluate(() => window.writes.filter(([s]) => s === "songs")),
    [["songs", "demo"]],
  );
  await click(a, "关闭歌曲管理");
  await c.getByText(/其他标签页已更新曲库/).waitFor();
  await c.getByText("別の歌", { exact: true }).click();
  await click(c, "歌曲管理");
  await c.getByLabel("整曲状态").selectOption("练习中");
  await click(c, "关闭歌曲管理");
  await c.close();
  await click(b, "歌曲管理");
  await b.getByLabel("整曲状态").selectOption("能独唱");
  await click(b, "关闭歌曲管理");
  await b.getByText(/其他标签页已修改曲库/).waitFor();
  const rescue = await download(b, "导出本页副本");
  assert.equal(rescue.songs[0].state, "能独唱");
  assert.equal(
    (await inspect(b)).songs.find((s) => s.id === "demo").state,
    "能跟唱",
  );
  await b.close();
  // Force an abort after the song write was scheduled. The catalog and song must roll back together.
  await a.evaluate(() => {
    window.failWrite = true;
  });
  await click(a, "歌曲管理");
  await a.getByLabel("整曲状态").selectOption("练习中");
  await click(a, "关闭歌曲管理");
  await a.getByText(/本机存储失败/).waitFor();
  const failed = await inspect(a);
  assert.equal(failed.songs.find((s) => s.id === "demo").state, "能跟唱");
  assert.equal(failed.meta[0].revision, 2);
  await click(a, "重试保存");
  await a.getByText("已保存本页更改").waitFor();
  const saved = await inspect(a);
  assert.equal(saved.meta[0].revision, 3);
  assert.equal(saved.meta[1].revision, 2);
  assert.equal(saved.songs.find((s) => s.id === "other").state, "练习中");
  assert.equal(saved.songs.find((s) => s.id === "demo").state, "练习中");
  assert.equal(saved.progress.find((p) => p.key === "demo").pos, 4200);
  await context.close();

  const invalid = await browser.newContext();
  invalid.setDefaultTimeout(7000);
  const broken = { version: 1, songs: [sample(), sample()] };
  const p = await seed(invalid, broken);
  await p.goto(base);
  await p.getByText(/曲库读取或升级失败/).waitFor();
  const rolledBack = await inspect(p);
  assert.equal(rolledBack.version, 1);
  assert.deepEqual(rolledBack.old, broken);
  console.log(
    "PASS legacy upgrade, blocked tab, JSON round trip, isolated progress, conflicts, recovery, transaction and migration rollback",
  );
} finally {
  await browser.close();
}
