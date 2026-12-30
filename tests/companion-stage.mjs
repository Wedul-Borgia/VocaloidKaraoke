import { sample } from "../src/domain/model.ts";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { join } from "node:path";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  page.setDefaultTimeout(17000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const btn = (name) => page.getByRole("button", { name, exact: true }).first();
  const click = (name) => btn(name).click();
  const shot = async (name) => {
    if (process.env.LIVE2D_SHOTS)
      await page
        .locator(".screen")
        .screenshot({ path: join(process.env.LIVE2D_SHOTS, name + ".png") });
  };
  const canvas = page.locator(".stagePartner canvas");
  const phase = async (name) => {
    await page.waitForFunction(
      (n) =>
        document.querySelector(".stagePartner canvas")?.dataset.phase === n,
      name,
    );
    console.log(name, await page.getByLabel("播放进度").inputValue());
  };
  await page.goto(process.env.TEST_URL || "http://127.0.0.1:5173/", {
    timeout: 45000,
  });
  await click("练习手帐");
  const song = sample();
  const v = song.versions[0];
  v.lines[0].a = 1400;
  v.lines[0].b = 4300;
  v.lines[1].a = 9300;
  v.lines[1].b = 11800;
  v.lines[2].a = 12100;
  v.lyricLeadMs = 300;
  await page.locator("input[type=file]").setInputFiles({
    name: "stage.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ version: 1, songs: [song] })),
  });
  await click("导入并覆盖冲突");
  await page.getByText("曲库已导入").waitFor();
  await click("首页");
  await page.locator(".companionStage canvas[data-ready=true]").waitFor();
  await click("练歌伴侣");
  await page.getByRole("checkbox", { name: "显示模型水印" }).uncheck();
  await page.keyboard.press("Escape");
  await click("开始练习");
  await phase("idle");
  assert.equal(await page.getByLabel("歌词提前毫秒").inputValue(), "300");
  // Observe the phase transition in the same frame as the player's range input.
  await canvas.evaluate((node) => {
    const observer = new MutationObserver(() => {
      if (node.dataset.phase === "sing") {
        node.dataset.first = document.querySelector(
          'input[aria-label="播放进度"]',
        ).value;
        observer.disconnect();
      }
    });
    observer.observe(node, {
      attributes: true,
      attributeFilter: ["data-phase"],
    });
  });
  await click("播放");
  await phase("intro");
  await phase("sing");
  const first = Number(await canvas.getAttribute("data-first"));
  console.log("first draw at", first);
  assert(first >= 990 && first < 1400, "应使用校准后的起唱时间");
  await page.waitForTimeout(490);
  await shot("stage-sing");
  await click("暂停");
  await phase("idle");
  await click("播放器设置");
  await click("靠左");
  await page.locator(".stagePartner[data-side=left]").waitFor();
  await click("隐藏");
  await canvas.waitFor({ state: "detached" });
  await click("靠右");
  await page.keyboard.press("Escape");
  await phase("idle");
  await click("播放");
  await phase("interlude");
  await page.waitForTimeout(550);
  await shot("stage-rest");
  await page.getByLabel("倍速").selectOption("1.25");
  await phase("gap");
  await phase("sing");
  await click("暂停");
  await click("循环");
  await btn("暂停").waitFor();
  await phase("sing");
  await page.waitForFunction(
    () => document.querySelector(".screen audio").currentTime > 10.8,
  );
  await page.waitForFunction(
    () => document.querySelector(".screen audio").currentTime < 9.9,
  );
  await phase("sing");
  await click("暂停");
  const originalCanvas = await canvas.elementHandle();
  await click("全屏播放");
  await canvas.waitFor({ state: "detached" });
  await page.locator(".floatingPartner").waitFor({ state: "hidden" });
  assert.ok(await originalCanvas.evaluate((el) => el.isConnected));
  await click("退出全屏");
  await phase("idle");
  assert.ok(
    await canvas.evaluate((el, original) => el === original, originalCanvas),
  );
  await click("学习模式");
  await canvas.waitFor({ state: "detached" });
  await page.locator(".companionStage canvas[data-ready=true]").waitFor();
  await click("练歌模式");
  await phase("idle");
  await page.setViewportSize({ width: 390, height: 844 });
  await canvas.waitFor({ state: "detached" });
  assert.deepEqual(errors, []);
  console.log("PASS partner clock, loop, placement, KTV, learning and mobile");
} finally {
  await browser.close();
}
