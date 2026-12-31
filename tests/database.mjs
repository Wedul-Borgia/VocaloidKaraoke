import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  existsSync,
  readFileSync,
  writeFileSync,
  renameSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { voiceWav } from "../src/domain/recording.ts";
import { unpack } from "../src/browser/transfer.ts";
import { POST } from "../app/api/storage/route.js";
import { database, asset } from "../server/services/database.mjs";

const root = (process.env.UTA_DATA_DIR = mkdtempSync(
  join(tmpdir(), "uta-e2e-"),
));
const base = process.env.TEST_URL || "http://127.0.0.1:5173/";
const browser = await chromium.launch({ channel: "chrome" });
const errors = [];
async function open() {
  const p = await browser.newPage({ viewport: { width: 1366, height: 860 } });
  p.setDefaultTimeout(12000);
  p.on("pageerror", (err) => errors.push(err.message));
  // Route every storage operation through the real handler with a private data directory.
  await p.route("**/api/storage", async (route) => {
    const req = route.request();
    const headers = await req.allHeaders();
    headers.host = new URL(req.url()).host;
    headers["content-length"] = String(req.postDataBuffer().length);
    const response = await POST(
      new Request(req.url(), {
        method: "POST",
        headers,
        body: req.postDataBuffer(),
      }),
    );
    if (!response.ok) console.log(response.status, headers["content-type"]);
    await route
      .fulfill({
        status: response.status,
        headers: Object.fromEntries(response.headers),
        body: Buffer.from(await response.arrayBuffer()),
      })
      .catch(() => {});
  });
  await p.goto(base);
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await click("我的曲库");
  return { p, click };
}
try {
  const { p, click } = await open();
  const audio = Buffer.from(
    await voiceWav(new Float32Array(48000), 16000).arrayBuffer(),
  );
  const importSong = async (name) => {
    await click("本地导入");
    await p.getByLabel("选择本地媒体和字幕").setInputFiles({
      name: name + ".wav",
      mimeType: "audio/wav",
      buffer: audio,
    });
    await click("导入曲库 (1)");
    await p.locator(".song").filter({ hasText: name }).waitFor();
  };
  await importSong("Before");
  await p.evaluate(
    (bytes) =>
      new Promise((resolve) => {
        const req = indexedDB.open("uta-note-recordings", 1);
        req.onupgradeneeded = () =>
          req.result
            .createObjectStore("takes", { keyPath: "id" })
            .createIndex("version", "version");
        req.onsuccess = () => {
          const tx = req.result.transaction("takes", "readwrite");
          tx.objectStore("takes").put({
            id: "test",
            version: "demo",
            label: "ArchiveTest",
            range: { a: 0, b: 3000 },
            created: Date.now(),
            audio: new Blob([new Uint8Array(bytes)], { type: "audio/wav" }),
            marks: [],
          });
          tx.oncomplete = resolve.bind(null, true);
        };
      }),
    [...audio],
  );
  await click("备份与迁移");
  await p.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open("uta-note-companion", 1);
        req.onupgradeneeded = () => req.result.createObjectStore("companion");
        req.onsuccess = () => {
          const tx = req.result.transaction("companion", "readwrite");
          const store = tx.objectStore("companion");
          store.put(
            {
              id: "test-model",
              name: "TestModel",
              preferences: { hidden: true },
            },
            "info:test-model",
          );
          store.put(
            {
              name: "TestModel",
              moc: new File(["mock"], "fixture.moc3"),
              textures: [],
              expressions: {},
              motions: [],
              token: "test-model",
            },
            "model:test-model",
          );
          tx.oncomplete = () => {
            req.result.close();
            resolve(true);
          };
          tx.onabort = () => reject(tx.error);
        };
      }),
  );
  await click("迁移到 SQLite");
  await Promise.all([p.waitForNavigation(), click("确认迁移并启用共享曲库")]);
  assert.ok(existsSync(join(root, "database.sqlite")));
  await click("我的曲库");
  await importSong("After");
  const requests = [];
  const watch = (r) => {
    if (
      r.url().endsWith("/api/storage") &&
      r.headers()["content-type"] === "application/json"
    )
      requests.push(JSON.parse(r.postData()).op);
  };
  p.on("request", watch);
  await click("备份与迁移");
  await p.getByText("磁盘可用", { exact: false }).first().waitFor();
  assert.equal(requests.filter((op) => op === "scheduleGet").length, 1);
  for (const width of [390, 1366]) {
    await p.setViewportSize({ width, height: 840 });
    assert.ok(
      await p
        .locator(".transferDialog")
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
  }
  await click("ZIP 迁移");
  await p.getByText("录音 · 已选 1 / 1").waitFor();
  assert.equal(requests.filter((op) => op === "inventory").length, 1);
  assert.equal(requests.filter((op) => op === "file").length, 0);
  await p.getByText("媒体 · 已选 2 / 2").click();
  await click("全不选");
  const download = p.waitForEvent("download");
  await click("导出 ZIP 备份");
  const exported = await unpack(
    new Blob([readFileSync(await (await download).path())]),
  );
  assert.equal(exported.media.length, 0);
  assert.equal(exported.takes.length, 1);
  assert.equal(requests.filter((op) => op === "file").length, 1);
  p.off("request", watch);
  await click("快照与检查");
  await click("检查今日快照");
  await p.getByText(/数据库快照已就绪/).waitFor();
  const [day] = database(root, { op: "history" });
  const model = database(root, {
    op: "get",
    bucket: "models",
    id: "test-model",
  });
  assert.equal(model.files[0].name, "fixture.moc3");
  database(root, {
    op: "patch",
    bucket: "models",
    ids: ["test-model"],
    patch: null,
  });
  database(root, {
    op: "patch",
    bucket: "recordings",
    ids: ["test"],
    patch: null,
  });
  await p.reload();
  await click("我的曲库");
  await click("备份与迁移");
  await click("快照与检查");
  await click("查看历史快照");
  await click("查看模型 " + day);
  await p.getByRole("checkbox", { name: /TestModel/ }).check();
  await click("确认恢复模型（1）");
  await p.getByText(/已恢复 1 个模型/).waitFor();
  assert.deepEqual(
    database(root, { op: "get", bucket: "models", id: "test-model" }),
    model,
  );
  await click("查看模型 " + day);
  assert.ok(await p.getByRole("checkbox", { name: /TestModel/ }).isDisabled());
  await click("关闭模型列表");
  await click("预览 " + day);
  await p.getByText("录音 · 已选 1 / 1").waitFor();
  await click("取消预览");
  assert.equal(database(root, { op: "list", bucket: "recordings" }).length, 0);
  await click("预览 " + day);
  await click("确认恢复");
  await p.getByText(/恢复完成/).waitFor();
  assert.equal(
    database(root, { op: "list", bucket: "recordings" })[0].id,
    "test",
  );
  await click("完成");
  await click("备份与迁移");
  await click("快照与检查");
  await click("检查本机存储");
  await p.getByText("当前库附件检查通过").waitFor();
  const recording = database(root, {
    op: "get",
    bucket: "recordings",
    id: "test",
  });
  const audioPath = asset(root, "recordings", recording.files[0].id);
  const original = readFileSync(audioPath);
  const changed = Buffer.from(original);
  changed[changed.length - 1] ^= 1;
  writeFileSync(audioPath, changed);
  await click("校验附件内容");
  await p.getByText(/ArchiveTest.*内容校验不符/).waitFor();
  writeFileSync(audioPath, original);
  await click("校验附件内容");
  await p.getByText("内容校验通过 4 项").waitFor();
  writeFileSync(audioPath, "x");
  await p.reload();
  await click("我的曲库");
  await click("备份与迁移");
  await click("ZIP 迁移");
  await p.getByText(/无法加载备份列表/).waitFor();
  await click("快照与检查");
  await click("检查本机存储");
  await p.getByText(/ArchiveTest.*大小不符/).waitFor();
  writeFileSync(audioPath, original);
  await click("重新检查");
  await p.getByText("当前库附件检查通过").waitFor();
  await click("ZIP 迁移");
  await p.getByText("录音 · 已选 1 / 1").waitFor();
  const other = await open();
  for (const name of ["Before", "After"])
    await other.p.locator(".song").filter({ hasText: name }).waitFor();
  await other.p.locator(".song").filter({ hasText: "Before" }).click();
  await other.p.getByLabel("播放进度").waitFor();
  assert.equal(await other.p.locator("audio").evaluate((a) => a.duration), 3);
  await click("完整备份");
  await p.locator(".schedule summary").click();
  await p.getByLabel("频率", { exact: true }).selectOption("weekly");
  await p.getByLabel("保留最近", { exact: true }).selectOption("7");
  await click("保存备份计划");
  await p.getByText("备份计划已保存").waitFor();
  await click("刷新计划状态");
  await p.getByText(/定时完整备份.*每周日/).waitFor();
  assert.equal(
    await p.getByLabel("保留最近", { exact: true }).inputValue(),
    "7",
  );
  await click("创建完整备份");
  await p.getByText(/完整备份已保存/).waitFor();
  await p.locator(".fullBackup details:not(.schedule) summary").first().click();
  const backupId = (
    await p
      .locator(".fullBackup details:not(.schedule) small")
      .first()
      .innerText()
  ).trim();
  const archivedAudio = asset(
    join(root, "full-backups", backupId),
    "recordings",
    recording.files[0].id,
  );
  assert.deepEqual(readFileSync(archivedAudio), original);
  writeFileSync(archivedAudio, changed);
  await click("校验此备份");
  await p.getByText(/ArchiveTest.*内容校验不符/).waitFor();
  assert.ok(await p.getByRole("button", { name: "恢复此备份" }).isDisabled());
  assert.deepEqual(readFileSync(audioPath), original);
  writeFileSync(archivedAudio, original);
  await click("重新校验备份");
  await p.getByText("备份校验通过 · 数据库及 4 项附件").waitFor();
  await click("恢复此备份");
  await click("取消恢复");
  renameSync(audioPath, join(root, "removed-recording"));
  await click("恢复此备份");
  await Promise.all([p.waitForNavigation(), click("确认整库恢复")]);
  const restored = database(root, {
    op: "get",
    bucket: "recordings",
    id: "test",
  });
  assert.deepEqual(
    readFileSync(asset(root, "recordings", restored.files[0].id)),
    original,
  );
  await click("我的曲库");
  await click("备份与迁移");
  await click("查看完整备份");
  await p.getByText(/恢复前副本.*不完整/).waitFor();
  await click("快照与检查");
  await click("校验附件内容");
  await p.getByText("内容校验通过 4 项").waitFor();
  await Promise.all([p.waitForNavigation(), click("切回此浏览器旧数据")]);
  await click("我的曲库");
  await p.locator(".song").filter({ hasText: "Before" }).waitFor();
  assert.equal(
    await p.locator(".song").filter({ hasText: "After" }).count(),
    0,
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS SQLite migration, shared library, snapshots, full recovery after file loss and legacy mode",
  );
} finally {
  await browser.close();
}
