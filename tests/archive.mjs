import { chromium } from "playwright-core";
import { join } from "node:path";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { voiceWav } from "../src/domain/recording.ts";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1366, height: 880 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message)).on("request", (r) => {
    if (r.method() === "POST" && r.url().includes("/api/") && !(new URL(r.url()).pathname === "/api/storage" && r.postData() === '{"op":"status"}'))
      errors.push("unexpected POST");
  });
  p.setDefaultTimeout(16000);
  await p.addInitScript(() => {
    window.inputs = 0;
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: async () => {
        window.inputs++;
        const ctx = new AudioContext();
        await ctx.resume();
        const tone = ctx.createOscillator(),
          amp = ctx.createGain(),
          out = ctx.createMediaStreamDestination();
        tone.frequency.value = 440;
        amp.gain.value = 0.18;
        tone.connect(amp).connect(out);
        tone.start();
        return out.stream;
      },
    });
  });
  const btn = (name, parent = p) =>
    parent.getByRole("button", { name, exact: true }).first();
  const click = (name, parent) => btn(name, parent).click();
  const archive = p.locator(".recordArchive");
  const shot = async (name) => {
    if (process.env.ARCHIVE_SHOTS)
      await archive.screenshot({
        path: join(process.env.ARCHIVE_SHOTS, "archive-" + name + ".png"),
      });
  };
  await p.goto(process.env.TEST_URL || "http://127.0.0.1:5173/", {
    timeout: 100000,
  });
  await click("开始练习");
  await click("录音对照");
  await click("录音档案");
  await archive.getByText("还没有保存的录音").waitFor();
  await click("关闭录音档案");
  await p.getByLabel("跟随原唱录制").uncheck();
  await click("开始录音");
  await p.getByText("尚未保存", { exact: true }).waitFor();
  await click("节奏");
  await click("保存录音");
  await p.getByText("已保存到本机", { exact: true }).waitFor();
  const id = await p.getByLabel("历史录音").inputValue();
  await click("录音档案");
  await click("名称与备注");
  await p.getByLabel("录音名称").fill("第一次清唱");
  await p.getByLabel("练唱备注").fill("留意句尾的气息");
  await click("保存资料");
  await archive.getByText("留意句尾的气息").waitFor();
  await click("收藏录音");
  await archive
    .locator('button[aria-label="收藏录音"][aria-pressed=true]')
    .waitFor();
  await click("个人最佳");
  await archive
    .locator('button[aria-label="个人最佳"][aria-pressed=true]')
    .waitFor();
  await click("关闭录音档案");
  await p.keyboard.press("Escape");
  await p.locator(".recordStudio").waitFor({ state: "detached" });
  // Add older-format takes in the isolated browser only. No system microphone or imported library.
  const seed = await p.evaluate(async (id) => {
    const db = await new Promise((resolve) => {
      const r = indexedDB.open("uta-note-recordings");
      r.onsuccess = () => resolve(r.result);
    });
    const base = await new Promise((resolve) => {
      const r = db.transaction("takes").objectStore("takes").get(id);
      r.onsuccess = () => resolve(r.result);
    });
    const tx = db.transaction("takes", "readwrite"),
      store = tx.objectStore("takes");
    const sample = await new Promise((resolve) => {
      const r = store.get(id);
      r.onsuccess = () => resolve(r.result);
    });
    const data = {
      version: base.version,
      range: base.range,
      marks: [],
      label: base.label,
      audio: base.audio,
    };
    for (const [key, c] of [
      ["older", 80],
      ["later", 20],
      ["other", 0],
      ["part", 0],
    ]) {
      const item = {
        ...data,
        id: key,
        created: base.created + (c === 80 ? 1 : c === 20 ? 2 : 3) * 86400000,
      };
      if (key === "other") {
        item.version = "gone";
        item.origin = {
          song: "已移出曲库",
          version: "旧版本",
          line: "失联测试",
        };
      }
      if (key === "part") {
        item.range = { a: base.range.a + 400, b: base.range.b - 300 };
        item.label = "音准复练";
      }
      store.put(item);
    }
    await new Promise((res, rej) => {
      tx.oncomplete = res;
      tx.onabort = rej;
    });
    db.close();
    return { origin: sample.origin, range: base.range };
  }, id);
  assert(seed.origin.song);
  const sr = 44100;
  function wave(cents) {
    return voiceWav(
      Float32Array.from(
        { length: sr * 5 },
        (_, i) =>
          0.2 * Math.sin((2 * Math.PI * i * 440 * 2 ** (cents / 1200)) / sr),
      ),
      sr,
    );
  }
  for (const [key, c] of [
    ["older", 80],
    ["later", 20],
  ]) {
    const file = Buffer.from(await wave(c).arrayBuffer());
    await p.evaluate(
      async ({ key, b64 }) => {
        const db = await new Promise((resolve) => {
          const r = indexedDB.open("uta-note-recordings");
          r.onsuccess = () => resolve(r.result);
        });
        await new Promise((resolve, reject) => {
          const tx = db.transaction("takes", "readwrite"),
            s = tx.objectStore("takes"),
            r = s.get(key);
          r.onsuccess = () =>
            s.put({
              ...r.result,
              audio: new Blob(
                [Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))],
                { type: "audio/wav" },
              ),
            });
          tx.oncomplete = resolve;
          tx.onabort = reject;
        });
        db.close();
      },
      { key, b64: file.toString("base64") },
    );
  }
  await click("练习手帐");
  await click("录音档案");
  const list = archive.locator(".archiveList>div");
  await archive.getByText("5 份", { exact: true }).waitFor();
  await p.getByLabel("搜索录音").fill("句尾");
  assert.equal(await list.count(), 1);
  await click("清除筛选");
  await p.getByLabel("搜索录音").fill(seed.origin.line);
  assert.equal(await list.count(), 4);
  await list.nth(1).locator("button").click();
  await click("同句记录");
  assert.equal(await list.count(), 4);
  await click("同段记录");
  assert.equal(await list.count(), 3);
  await click("个人最佳");
  await archive
    .locator('button[aria-label="个人最佳"][aria-pressed=true]')
    .waitFor();
  await p.getByLabel("录音筛选").selectOption("best");
  assert.equal(await list.count(), 1);
  await p.getByLabel("录音筛选").selectOption("");
  await p.getByLabel("选择 B 轨").selectOption("older");
  await click("播放A 轨");
  await p.waitForFunction(
    () =>
      Number(document.querySelector('[aria-label="A 轨定位"]')?.value) > 350,
  );
  await click("播放B 轨");
  await btn("暂停B 轨").waitFor();
  assert(Number(await p.getByLabel("B 轨定位").inputValue()) >= 300);
  await click("暂停B 轨");
  await p.getByLabel("成长参考人声").selectOption("range-only");
  await click("分析同段变化");
  await archive.locator(".rangeHistory").waitFor();
  assert.equal(await archive.locator(".rangeHistory>div").count(), 3);
  await p.getByLabel("成长参考人声").selectOption(id);
  await click("分析同段变化");
  await archive.locator(".archiveChart").waitFor();
  console.log(await archive.locator(".archiveChart").innerText());
  assert.match(
    await archive.locator(".archiveChart").innerText(),
    /偏差减少 60 音分/,
  );
  await p.setViewportSize({ width: 1440, height: 1150 });
  await archive.evaluate((e) => (e.scrollTop = 0));
  await shot("desktop");
  for (const width of [390, 320]) {
    await p.setViewportSize({ width, height: 844 });
    assert(
      await archive.evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
      width + " overflow",
    );
    if (width === 390) {
      await archive.locator(".archiveChart").scrollIntoViewIfNeeded();
      await shot("mobile");
    }
  }
  await p.setViewportSize({ width: 1366, height: 880 });
  await click("清除筛选");
  await p.getByLabel("选择 B 轨").selectOption("part");
  assert.equal(await p.getByLabel("B 轨定位").getAttribute("max"), "4300");
  await p.getByLabel("成长参考人声").selectOption("");
  await p
    .getByLabel("选择成长参考音频")
    .setInputFiles({
      name: "voice.wav",
      mimeType: "audio/wav",
      buffer: Buffer.from(await wave(0).arrayBuffer()),
    });
  await click("分析同段变化");
  await archive.locator(".archiveChart").waitFor();
  assert.equal(await archive.locator(".archiveChart>div").count(), 3);
  await click("批量管理");
  await list.nth(2).locator("input").check();
  await click("批量收藏");
  await btn("批量管理").waitFor();
  await p.getByLabel("录音筛选").selectOption("favorite");
  assert.equal(await list.count(), 2);
  await click("清除筛选");
  await p.getByLabel("搜索录音").fill("失联测试");
  await click("批量管理");
  await click("全选筛选结果");
  await click("删除所选");
  await p.getByRole("alertdialog").waitFor();
  await p.keyboard.press("Escape");
  assert.equal(await list.count(), 1);
  await click("删除所选");
  await click("确认删除");
  await archive.getByText("没有匹配的录音").waitFor();
  await click("清除筛选");
  assert.equal(await list.count(), 4);
  await click("关闭录音档案");
  const download = p.waitForEvent("download");
  await click("导出备份");
  const json = await readFile(await (await download).path(), "utf8");
  assert(!json.includes("留意句尾") && !json.includes("audio/wav"));
  assert.equal(await p.evaluate(() => window.inputs), 1);
  assert.deepEqual(errors, []);
  console.log(
    "PASS legacy and new archive, song, search, notes, favorite, best, A/B, trend, narrow, confirmed delete, independent backup",
  );
} finally {
  await browser.close();
}
