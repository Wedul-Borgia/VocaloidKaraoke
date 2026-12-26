import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const b = await chromium.launch({ channel: "chrome", headless: true });
try {
  const p = await b.newPage({ viewport: { width: 1440, height: 960 } });
  const errors = [];
  p.on("pageerror", (e) => {
    console.error(e);
    errors.push(e);
  });
  p.setDefaultTimeout(5000);
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const fill = (name, s) => p.locator("[name=" + name + "]").fill(s);
  const home = "http://127.0.0.1:5173/";
  await p.goto(home);
  await p.waitForSelector(".hero");
  await p.screenshot({ path: ".test-home.png" });
  await p.setViewportSize({ width: 390, height: 844 });
  await p.screenshot({ path: ".test-mobile.png", fullPage: true });
  await click("开始练习");
  await click("播放");
  await p.waitForFunction(
    () => document.querySelector("audio").currentTime > 0.2,
  );
  await click("循环");
  await p.locator(".list button").nth(1).click();
  await p.evaluate(() => (document.querySelector("audio").currentTime = 9.99));
  await p.waitForFunction(() => {
    const a = document.querySelector("audio");
    return a.currentTime >= 5 && a.currentTime < 5.8;
  });
  await click("暂停");
  await p.screenshot({ path: ".test-room.png", fullPage: true });
  assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  await click("我的曲库");
  await click("添加歌曲");
  await fill("name", "テスト曲");
  await fill("url", "https://www.bilibili.com/video/BV1234567890?p=2");
  await click("保存");
  await click("编辑模式");
  await click("新增首句");
  await fill("a", "01:20");
  await fill("b", "01:25");
  await fill("jp", "テスト");
  await click("保存新句");
  await click("练歌模式");
  await p.locator(".list button").first().click();
  await click("还会卡");
  await click("歌曲管理");
  await click("心得 / 翻唱");
  await fill("ref", "demo.wav");
  await click("保存记录");
  await click("歌曲管理");
  await click("添加版本");
  await fill("url", "https://youtu.be/12345678901");
  await fill("label", "原唱");
  await click("保存");
  await p.waitForSelector("text=加载 YouTube 视频");
  await p.reload();
  await click("继续练习");
  assert.match(await p.locator("a").getAttribute("href"), /p=2&t=78/);
  await click("练习手帐");
  const [download] = await Promise.all([
    p.waitForEvent("download"),
    click("导出备份"),
  ]);
  const q = await b.newPage();
  q.setDefaultTimeout(5000);
  await q.goto(home);
  await q.getByRole("navigation").getByText("练习手帐").click();
  await q.locator("input[type=file]").setInputFiles(await download.path());
  await q.getByText("导入并覆盖冲突").click();
  await q
    .locator(".reviewList")
    .getByText("demo.wav", { exact: true })
    .waitFor();
  await q.getByRole("navigation").getByText("生词本").click();
  await q.getByText("还没有收藏单词").waitFor();
  assert.equal(errors.length, 0);
  console.log(
    "PASS mobile, loop, Bilibili, notes, versions, resume and backup",
  );
} finally {
  await b.close();
}
