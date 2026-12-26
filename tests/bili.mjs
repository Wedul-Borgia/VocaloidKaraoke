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
    await click("我的曲库");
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
    if (exact)
      await p.getByText(/已同步 B 站进度/).waitFor({ state: "attached" });
    const state = () =>
      video.evaluate((v) => [v.currentTime, v.paused, v.muted]);
    async function waitForPlayback(from) {
      await video.waitFor({ state: "attached" });
      const frame = p
        .frames()
        .find((f) => f.url().startsWith("https://player.bilibili.com/"));
      await frame.waitForFunction(
        (start) => {
          const v = document.querySelector("video");
          return v && !v.paused && v.readyState >= 2 && v.currentTime >= start;
        },
        from,
        { timeout: 30000 },
      );
    }
    // Without the extension, the estimated lyrics clock can advance while the
    // remote video is still buffering. Verify both clocks independently.
    await Promise.all([
      waitForPlayback(10),
      p
        .locator(".list .active")
        .filter({ hasText: /line-[6789]/ })
        .waitFor(),
    ]);
    console.log({
      exact,
      video: await state(),
      lyrics: await p.locator(".lyrics").innerText(),
      errors,
    });
    assert(!(await state())[1]);
    assert((await state())[0] >= 10);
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
    await waitForPlayback(6);
    console.log(
      "second click",
      await state(),
      await p.locator(".lyrics").innerText(),
    );
    const [seconds, paused] = await state();
    assert(!paused && seconds >= 6 && seconds < 12);
    if (exact) {
      const guard = p.locator(".biliGuard");
      await guard.click();
      await p.getByRole("button", { name: "播放", exact: true }).waitFor();
      assert((await state())[1]);
      await click("播放");
      await p.getByRole("button", { name: "暂停", exact: true }).waitFor();
      await click("暂停");
      await p.getByRole("button", { name: "播放", exact: true }).waitFor();
      const slider = p.getByLabel("播放进度");
      const box = await slider.boundingBox();
      await slider.click({
        position: { x: box.width * 0.35, y: box.height / 2 },
      });
      await p.waitForTimeout(650);
      const moved = await state();
      console.log("paused scrub", moved);
      assert(moved[1] && Math.abs(moved[0] - seconds) > 1);
      assert(
        Math.abs(moved[0] * 1000 - Number(await slider.inputValue())) < 300,
      );
      await p.getByTitle("回退 3 秒").click();
      await p.waitForTimeout(550);
      assert(Math.abs((await state())[0] - moved[0] + 3) < 0.5);
      await p.getByLabel("倍速").selectOption("0.75");
      await p.waitForTimeout(300);
      assert.equal(await video.evaluate((el) => el.playbackRate), 0.75);
      const muted = (await state())[2];
      await click(muted ? "取消静音" : "静音");
      await p.waitForTimeout(300);
      assert.notEqual((await state())[2], muted);
      await click("防误触");
      assert.equal(await guard.count(), 0);
      assert.equal(await p.locator("iframe").getAttribute("inert"), null);
      await click("防误触");
      await guard.waitFor();
      await p.evaluate(() => document.activeElement.blur());
      await p.keyboard.press("Space");
      await p.getByRole("button", { name: "暂停", exact: true }).waitFor();
      await p.locator(".list button").nth(2).click();
      await click("循环");
      await p.waitForFunction(() => {
        const pos = Number(document.querySelector(".timeline input").value);
        if (
          window.prevMs > 5600 &&
          window.prevMs < 6100 &&
          pos >= 4000 &&
          pos < 4400
        )
          return true;
        window.prevMs = pos;
        return false;
      });
      assert.equal(p.context().pages().length, 1);
      console.log(
        "PASS guard, external controls, seeking, rate, mute, keyboard, loop",
      );
    }
    await p.close();
  }
} finally {
  await browser.close();
}
