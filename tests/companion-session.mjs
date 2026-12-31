import { sample } from "../src/domain/model.ts";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { resolve, join } from "node:path";
const directory = process.env.LIVE2D_DIR;
assert(directory, "请指定 LIVE2D_DIR");
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (e) => {
    if (e.type() === "error") console.log(e.text().slice(0, 150));
  });
  const button = (name) =>
    page.getByRole("button", { name, exact: true }).first();
  const click = (name) => button(name).click();
  const toggle = (name) => page.getByRole("checkbox", { name, exact: true });
  const menu = () => click("练歌伴侣");
  const canvas = page.locator(".companionStage canvas[data-ready=true]");
  const close = () => page.keyboard.press("Escape");
  const shot = async (name, selector = ".hero") => {
    await page.waitForTimeout(550);
    if (process.env.LIVE2D_SHOTS)
      await page
        .locator(selector)
        .screenshot({ path: join(process.env.LIVE2D_SHOTS, name + ".png") });
  };
  await page.goto(process.env.TEST_URL || "http://127.0.0.1:5173/", {
    timeout: 45000,
  });
  await click("练习手帐");
  const song = sample();
  const line = song.versions[0].lines[0];
  song.versions[0].lines[1].grade = "还会卡";
  song.versions[0].lines[1].date = Date.now() - 4 * 86400000;
  line.terms = [
    {
      surface: "駅",
      base: "駅",
      pos: "名词",
      reading: "えき",
      meaning: "车站",
      learned: false,
    },
  ];
  await page.locator("input[type=file]").setInputFiles({
    name: "plan.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ version: 1, songs: [song] })),
  });
  await click("导入并覆盖冲突");
  await page.getByText("曲库已导入").waitFor();
  await click("首页");
  await button("开始今日练习").waitFor();
  await canvas.waitFor();
  await click("关闭练歌伴侣");
  await page
    .locator(".companionControls input")
    .setInputFiles(resolve(directory));
  await canvas.waitFor();
  await menu();
  await toggle("显示模型水印").uncheck();
  await shot("options", ".companionPanel");
  await close();
  await shot("newhero");
  assert.match(await page.locator(".companionHint").innerText(), /1 处生词/);
  for (const name of ["拿葱", "前倾", "脸红", "比心"]) {
    await menu();
    await click(name);
    await shot(name, ".companionStage");
  }
  await page.waitForTimeout(2200);
  await menu();
  await toggle("Q 版").check();
  await click("记住此模型");
  await page.getByText("已记住此模型", { exact: true }).waitFor();
  await close();
  await shot("q");
  await page.reload();
  await canvas.waitFor();
  assert.equal(await canvas.getAttribute("data-mini"), "true");
  assert.equal(await canvas.getAttribute("data-watermark"), "false");
  await page.setViewportSize({ width: 975, height: 700 });
  await shot("qnarrow");
  await click("隐藏练习提示");
  await click("关闭练歌伴侣");
  await page.reload();
  await menu();
  await page.getByRole("button", { name: /^显示 (?!内置)/ }).click();
  await canvas.waitFor();
  assert.equal(await page.locator(".companionHint").count(), 0);
  await menu();
  await page.getByRole("button", {name: /^清除记忆 /}).click();
  await click("确认清除");
  await button("记住此模型").waitFor();
  await toggle("练习提示").check();
  await close();
  await click("一起复习");
  await click("查看释义");
  await click("稍后再练");
  await page.locator(".roundFeedback").filter({ hasText: "駅" }).waitFor();
  await click("继续练习歌词");
  await button("停止 1/1").waitFor();
  await click("还会卡");
  await page.locator(".trainingResult .roundFeedback").waitFor();
  await click("返回今日练习");
  await page.reload();
  await menu();
  await button("选择模型文件夹").waitFor();
  assert.equal(await canvas.count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    "PASS interactions, opt-in save, restore, hide, forget and round feedback",
  );
} finally {
  await browser.close();
}
