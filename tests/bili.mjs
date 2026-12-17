import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const exact of [false, true]) {
    const p = await browser.newPage();
    p.setDefaultTimeout(18000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    if (exact)
      await p.addInitScript({
        content:
          "if(location.origin==='https://player.bilibili.com')" +
          (await readFile("bili-sync/sync.js", "utf8")),
      });
    await p.goto("http://127.0.0.1:5173/");
    const click = (name) =>
      p.getByRole("button", { name, exact: true }).first().click();
    await click("添加歌曲");
    await p
      .locator("[name=url]")
      .fill("https://www.bilibili.com/video/BV1B7411m7LV");
    await p.locator("[name=name]").fill("示例");
    await click("保存");
    const lrc = Array.from(
      { length: 20 },
      (_, i) => "[00:" + String(i * 2).padStart(2, "0") + ".00]line-" + i,
    ).join("\n");
    await p.locator(".lyricTool input[type=file]").setInputFiles({
      name: "sample.lrc",
      mimeType: "text/plain",
      buffer: Buffer.from(lrc),
    });
    await click("加入当前版本");
    await p.getByText(/已加入 20 句/).waitFor();
    await p.locator(".list button").nth(5).click();
    const video = p.frameLocator("iframe").locator("video").first();
    await video.waitFor({ state: "attached" });
    if (exact) await p.getByText(/已同步 B 站进度/).waitFor();
    const state = () =>
      video.evaluate((v) => [v.currentTime, v.paused, v.muted]);
    await p.waitForTimeout(3600);
    console.log({
      exact,
      video: await state(),
      lyrics: await p.locator(".lyrics").innerText(),
      errors,
    });
    assert(!(await state())[1]);
    assert((await state())[0] >= 10);
    await p
      .locator(".list .active")
      .filter({ hasText: /line-[6789]/ })
      .waitFor();
    if (exact) {
      await video.evaluate((v) => {
        v.pause();
        v.currentTime = 24.25;
      });
      await p.locator(".list .active").filter({ hasText: "line-12" }).waitFor();
      await p.waitForTimeout(2400);
      assert.match(await p.locator(".lyrics").innerText(), /line-12/);
    } else await video.evaluate((v) => v.pause());
    await p.locator(".list button").nth(3).click();
    await p.waitForTimeout(4000);
    console.log(
      "second click",
      await state(),
      await p.locator(".lyrics").innerText(),
    );
    const [seconds, paused] = await state();
    assert(!paused && seconds >= 6 && seconds < 12);
    await p.close();
  }
} finally {
  await browser.close();
}
