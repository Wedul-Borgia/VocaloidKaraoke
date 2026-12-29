import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { sample, validate } from "../src/domain/model.ts";
import { readFile } from "node:fs/promises";
const song = sample(),
  v = song.versions[0],
  other = sample();
v.lyricLeadMs = 200;
Object.assign(v.lines[0], { grade: "还会卡", date: 200 });
Object.assign(v.lines[1], { grade: "能跟唱", date: 180, b: 5800 });
other.id = "second";
other.name = "另一首练习曲";
const remote = other.versions[0];
remote.key = "yt:abcdefghijk";
remote.url = "https://youtu.be/abcdefghijk";
Object.assign(remote.lines[0], { grade: "还会卡", date: 100 });
const data = { version: 1, songs: [song, other] };
validate(data);
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({
    viewport: { width: 1366, height: 768 },
    reducedMotion: "reduce",
  });
  p.setDefaultTimeout(10000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const btn = (name) => p.getByRole("button", { name, exact: true }).first();
  const click = (name) => btn(name).click();
  const panel = p.locator(".trainingPanel");
  const audio = p.locator("audio");
  const snap = (name) =>
    p.screenshot({
      path: ".test-v125-" + name + ".png",
      animations: "disabled",
    });
  await p.goto(process.env.TEST_URL || "http://127.0.0.1:5173/");
  await click("练习手帐");
  await p.locator("input[type=file]").setInputFiles({
    name: "practice.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(data)),
  });
  await click("导入并覆盖冲突");
  await p.getByText("曲库已导入").waitFor();
  await click("待复习");
  await p.getByLabel("手帐歌曲").selectOption("demo");
  await click("难句专项");
  const list = p.locator(".trainingList input");
  assert.equal(await list.count(), 2);
  await p.getByLabel("专项范围").selectOption("还会卡");
  assert.equal(await list.count(), 1);
  await p.getByLabel("专项范围").selectOption("待复习");
  await p.getByLabel("专项歌曲").selectOption("");
  assert.equal(await list.count(), 3);
  await click("取消全选");
  assert(await btn("开始专项").isDisabled());
  await click("全选");
  await list.first().uncheck();
  await p.getByLabel("提前播放").selectOption("1");
  await p.getByLabel("每句重复").selectOption("3");
  await p.getByLabel("每遍间隔").selectOption("1");
  await snap("setup");
  await click("开始专项");
  await btn("停止 1/3").waitFor();
  assert.match(await panel.innerText(), /追着晚霞/);
  assert(
    await audio.evaluate((a) => a.currentTime >= 3.79 && a.currentTime < 5.6),
  );
  await audio.evaluate((a) => {
    window.original = a;
    a.currentTime = 5.61;
  });
  await p.waitForFunction(() => window.original.paused);
  await btn("停止 2/3").waitFor();
  assert(
    await audio.evaluate((a) => a.currentTime >= 3.79 && a.currentTime < 5.6),
  );
  await snap("round");
  await click("暂停");
  await p.waitForFunction(() => window.original.paused);
  await btn("停止 2/3").waitFor();
  await click("播放");
  await p.waitForFunction(() => !window.original.paused);
  await audio.evaluate((a) => (a.currentTime = 5.61));
  await p.waitForFunction(() => window.original.paused);
  await click("播放");
  await btn("停止 3/3").waitFor();
  await p.waitForFunction(
    () =>
      window.original.paused &&
      Math.abs(window.original.currentTime - 3.8) < 0.1,
  );
  await btn("练唱本句").waitFor();
  await click("练唱本句");
  await btn("停止 1/3").waitFor();
  await click("精读本句");
  await click("精读 追いかけて");
  await p.locator(".wordCard").waitFor();
  await click("关闭词卡");
  await click("返回专项");
  await panel.waitFor();
  assert.match(await panel.innerText(), /1 \/ 2/);
  assert(await audio.evaluate((a) => a === window.original && a.paused));
  await click("已唱顺");
  await btn("加载 YouTube 视频").waitFor();
  assert.match(await panel.innerText(), /2 \/ 2/);
  await click("跳过本句");
  await p.locator(".trainingResult").waitFor();
  assert.match(
    await panel.innerText(),
    /已评 1 \/ 2 句 · 已唱顺 1 句 · 待练 1 句/,
  );
  assert.match(await panel.innerText(), /能跟唱 → 已唱顺/);
  await click("再练剩余 1 句");
  await click("结束本轮");
  await click("完成专项");
  assert.equal(await p.getByLabel("手帐歌曲").inputValue(), "demo");
  await click("练习本句");
  await btn("播放").waitFor();
  await click("难句专项");
  await p.getByLabel("专项范围").selectOption("全部歌词");
  assert.equal(await list.count(), 3);
  await list.nth(1).uncheck();
  await p.getByLabel("每句重复").selectOption("5");
  await p.getByLabel("每遍间隔").selectOption("0");
  await p.getByLabel("提前播放").selectOption("0");
  await click("开始专项");
  await btn("停止 1/5").waitFor();
  await click("还会卡");
  await btn("停止 1/5").waitFor();
  await panel
    .getByText(/去下一座城吧/)
    .first()
    .waitFor();
  await click("停止 1/5");
  for (const [width, height] of [
    [390, 844],
    [320, 640],
    [768, 1024],
    [844, 390],
  ]) {
    await p.setViewportSize({ width, height });
    await p.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done(0))),
        ),
    );
    assert(
      await p.evaluate(
        () =>
          document.body.scrollWidth <= innerWidth &&
          [...document.querySelectorAll(".trainingPanel button")].every(
            (b) => b.clientWidth + 1 >= b.scrollWidth,
          ),
      ),
      width + "px overflow",
    );
    if (width === 390)
      await p.screenshot({ path: ".test-v125-mobile.png", fullPage: true });
  }
  await p.setViewportSize({ width: 1366, height: 768 });
  await click("已唱顺");
  await p.locator(".trainingResult").waitFor();
  await snap("result");
  await click("完成专项");
  await btn("困难句连练").waitFor();
  await click("返回手帐");
  const download = p.waitForEvent("download");
  await click("导出备份");
  const backup = JSON.parse(
    await readFile(await (await download).path(), "utf8"),
  );
  assert.deepEqual(
    backup.songs
      .find((s) => s.id === song.id)
      .versions[0].lines.map((l) => l.grade),
    ["还会卡", "已唱顺", "已唱顺"],
  );
  assert.equal(
    backup.songs.find((s) => s.id === other.id).versions[0].lines[0].grade,
    "还会卡",
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS scoped selection, lead and repeats, study return, cross-song, retry, ratings, mobile, backup",
  );
} finally {
  await browser.close();
}
