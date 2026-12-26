import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await p.goto("http://127.0.0.1:5173/");
  await click("开始练习");
  await p.locator(".lyricTool input[type=file]").setInputFiles({
    name: "demo.lrc",
    mimeType: "text/plain",
    buffer: Buffer.from("[00:01]約束 契り 初夏の風がつつむ\n[00:04]カナだけ"),
  });
  await click("加入当前版本");
  await p.getByText(/已加入 2 句/).waitFor();
  const seek = async (ms) => {
    await p.locator("audio").evaluate((a, ms) => {
      a.currentTime = ms / 1000;
    }, ms);
    await p.waitForFunction(
      (ms) =>
        Number(
          document
            .querySelector(".karaoke")
            ?.style.getPropertyValue("--elapsed"),
        ) ===
        ms - 1000,
      ms,
    );
    await p.waitForTimeout(150);
  };
  const colors = () =>
    p
      .locator(".jpCaption .sung-char")
      .evaluateAll((els) =>
        els.map((el) => getComputedStyle(el).backgroundPositionX),
      );
  await seek(2450);
  await p.locator(".lyrics rt").first().waitFor();
  await p.locator(".lyrics").screenshot({ path: ".test-sweep.png" });
  const half = await colors();
  console.log(half);
  assert.equal(half[0], "0%");
  assert.equal(half.at(-1), "100%");
  await p.waitForTimeout(250);
  assert.deepEqual(await colors(), half);
  await seek(1000);
  assert((await colors()).every((c) => c === "100%"));
  await click("播放");
  await p.waitForFunction(
    () => document.querySelector("audio").currentTime > 1.8,
  );
  await click("暂停");
  assert.equal((await colors())[0], "0%");
  await click("循环");
  await click("暂停");
  await seek(3950);
  await click("播放");
  await p.waitForFunction(
    () => document.querySelector("audio").currentTime < 1.25,
  );
  await click("暂停");
  assert.equal((await colors()).at(-1), "100%");
  await click("播放器设置");
  await click("假名");
  await seek(2450);
  assert.equal((await colors())[0], "0%");
  assert.equal(await p.locator(".lyrics rt").count(), 0);
  console.log("PASS playback, pause, seek, loop and kana toggle");
} finally {
  await browser.close();
}
