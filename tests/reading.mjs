import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { sample, validate } from "../src/domain/model.ts";
import { voiceWav } from "../src/domain/recording.ts";
const song = sample();
const other = sample();
other.name = "追いかける夢";
other.id = "second";
const v = other.versions[0];
v.key = "yt:abcdefghijk";
v.url = "https://youtu.be/abcdefghijk";
v.label = "原唱";
Object.assign(v.lines[1], {
  id: "target",
  jp: "夢を追いかける",
  kana: "",
  zh: "追逐梦想",
  grammar: "",
});
const local = sample();
local.name = "本地例句";
local.id = "third";
const localVersion = local.versions[0];
localVersion.key = "local:audio:" + crypto.randomUUID();
localVersion.url = "";
localVersion.lines = [
  {
    ...v.lines[1],
    id: "local-example",
    jp: "風を追いかける",
    a: 300,
    b: 1400,
    zh: "追风",
  },
];
const data = { version: 1, songs: [song, other, local] };
validate(data);
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  p.setDefaultTimeout(6500);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("request", (r) => {
    if (r.url().includes("/api/study")) errors.push("unexpected AI");
  });
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await p.route("**/api/storage", (r) =>
    r.fulfill({ json: { active: false } }),
  );
  await p.goto("http://127.0.0.1:5173/");
  await click("我的曲库");
  await p.getByLabel("导入曲库").setInputFiles({
    name: "study.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(data)),
  });
  await click("只加新歌");
  await p.getByText("曲库已导入", { exact: true }).waitFor();
  const wav = await voiceWav(new Float32Array(32000), 16000).arrayBuffer();
  await p.evaluate(
    ({ key, bytes }) =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open("uta-note", 2);
        req.onsuccess = () => {
          const db = req.result,
            tx = db.transaction("library", "readwrite");
          tx.objectStore("library").put(
            new File([new Uint8Array(bytes)], "silence.wav", {
              type: "audio/wav",
            }),
            key,
          );
          tx.oncomplete = () => {
            db.close();
            resolve(true);
          };
          tx.onabort = () => reject(tx.error);
        };
      }),
    { key: localVersion.key, bytes: [...new Uint8Array(wav)] },
  );
  await p.reload();
  await click("开始练习");
  await click("学习模式");
  await click("下一句");
  await click("精读 追いかけて");
  assert.match(await p.locator(".wordCard").innerText(), /追いかける/);
  await p.waitForFunction(() => {
    const a = document.querySelector("audio");
    return !a.paused && a.currentTime >= 5;
  });
  await p.waitForFunction(() => {
    const a = document.querySelector("audio");
    return a.paused && a.currentTime >= 5 && a.currentTime < 10;
  });
  await click("关闭词卡");
  await click("追いかけ");
  await click("曲库例句");
  await click("收起例句");
  assert.equal(await p.locator(".readingMatches").count(), 0);
  await click("曲库例句");
  const match = p
    .locator(".readingMatches .exampleOpen")
    .filter({ hasText: "追逐梦想" });
  await match.waitFor();
  assert.equal(await match.count(), 1);
  await p.waitForFunction(()=>{
    const play=document.querySelector(".examplePlay");
    const body=play?.closest(".termBody");
    return body && play.getBoundingClientRect().bottom<=body.getBoundingClientRect().bottom+1;
  });
  await p.locator(".study").screenshot({ path: ".test-reading.png" });
  await p.setViewportSize({ width: 375, height: 812 });
  await click("试听例句");
  await p.getByRole("button", { name: "停止例句" }).waitFor();
  assert.ok(await p.locator("audio").evaluate((a) => a.paused));
  await p.getByRole("button", { name: "试听例句" }).waitFor();
  await click("试听例句");
  await click("停止例句");
  await p.getByRole("button", { name: "试听例句" }).waitFor();
  assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  await match.click();
  await p.getByText("追逐梦想", { exact: true }).first().waitFor();
  await click("精读 追いかける");
  await p.locator(".readDetail").waitFor();
  await click("听片段");
  await p.getByText(/请先加载视频，B 站需连接/).waitFor();
  await click("关闭词卡");
  await click("返回上一句精读");
  await p.getByRole("button", { name: "精读 追いかけて" }).waitFor();
  await p.waitForFunction(
    () => document.activeElement?.getAttribute("aria-label") === "追いかけ",
  );
  assert.deepEqual(errors, []);
  console.log("PASS 精读、试听、跨歌曲例句、手机布局、播放器未加载提示");
} finally {
  await b.close();
}
