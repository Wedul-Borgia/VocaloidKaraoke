import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { sample, validate } from "../src/domain/model.ts";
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
const data = { version: 1, songs: [song, other] };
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
  await p.goto("http://127.0.0.1:5173/");
  await click("我的曲库");
  await p.getByLabel("导入曲库").setInputFiles({
    name: "study.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(data)),
  });
  await click("只加新歌");
  await p.getByText("曲库已导入", { exact: true }).waitFor();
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
  const match = p.locator(".readingMatches button");
  await match.waitFor();
  assert.equal(await match.count(), 1);
  await p.locator(".study").screenshot({ path: ".test-reading.png" });
  await p.setViewportSize({ width: 375, height: 812 });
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
