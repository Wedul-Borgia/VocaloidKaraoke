import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1198, height: 909 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(6500);
  await p.emulateMedia({ reducedMotion: "no-preference" });
  await p.goto(process.env.TEST_URL || "http://127.0.0.1:5173/");
  const stage = p.locator(".stage");
  const click = (name) =>
    stage.getByRole("button", { name, exact: true }).click();
  await p.getByRole("button", { name: "开始练习" }).click();
  const audio = p.locator("audio");
  const original = await audio.elementHandle();
  await stage.getByLabel("倍速").selectOption("0.75");
  await audio.evaluate((a) => (a.currentTime = 2.1));
  await p.getByRole("button", { name: "全屏播放" }).click();
  await stage.locator(".singing rt").first().waitFor();
  await stage.locator(".upcoming rt").first().waitFor();
  await p.keyboard.press("c");
  await stage.locator(".ktvZh").first().waitFor();
  await p.screenshot({ path: ".test-ktv.png" });
  assert.equal(
    await original.evaluate((a) => a.isConnected && a.playbackRate),
    0.75,
  );
  const preview = await stage.locator(".waiting").elementHandle();
  await stage.locator(".ktvLyrics").evaluate((el) => {
    el.addEventListener("transitionrun", (e) => {
      if (e.propertyName === "scale") e.target.dataset.promoted = "true";
    });
  });
  await click("下一句");
  await p.waitForFunction(() =>
    document.querySelector(".ktvSlot:nth-child(2).singing"),
  );
  assert.equal(await audio.evaluate((a) => a.currentTime), 5);
  assert(
    await preview.evaluate(
      (el) => el.isConnected && el.classList.contains("live"),
    ),
  );
  const timings = (selector) =>
    stage.locator(selector).evaluate((el) =>
      el
        .getAnimations({ subtree: true })
        .filter(
          (a) =>
            !a.effect.target.closest("rt") && a.effect.getKeyframes()[0].filter,
        )
        .map((a) => {
          const { delay, duration } = a.effect.getTiming();
          return [delay, duration];
        }),
    );
  assert.deepEqual(await timings(".live"), []);
  assert.deepEqual(
    await timings(".waiting .ktvText"),
    Array.from("次の街へ行こう", (_, i) => [120 + i * 45, 520]),
  );
  assert.deepEqual(
    await timings(".waiting .ktvZh"),
    Array.from("去下一座城吧", (_, i) => [120 + i * 45, 520]),
  );
  await stage.locator('.live[data-promoted="true"]').waitFor();
  await stage.locator(".departing").waitFor({ state: "detached" });
  await p.emulateMedia({ reducedMotion: "reduce" });
  await p.keyboard.press("ArrowLeft");
  assert.equal(await audio.evaluate((a) => a.currentTime), 0);
  assert.deepEqual(await timings(".ktvLyrics"), []);
  await p.emulateMedia({ reducedMotion: "no-preference" });
  await p.keyboard.press("k");
  assert.equal(await stage.locator("rt").count(), 0);
  await p.keyboard.press("k");
  await click("歌词设置");
  await stage.getByLabel("字体").selectOption("1");
  await stage.getByLabel("歌词上移").press("ArrowRight");
  await stage.getByLabel("起唱倒计时").selectOption("10");
  await stage.getByLabel("控制栏隐藏").selectOption("0");
  assert.equal(await stage.locator(".ktvLyrics").evaluate(el=>el.style.getPropertyValue("--lift")), "5dvh");
  assert.match(await stage.locator(".ktvText").first().evaluate(el=>getComputedStyle(el).fontFamily), /Mincho/);
  await click("完成");
  await click("退出 KTV");
  await stage.locator(".ktvHead").waitFor({state:"detached"});
  await click("全屏播放");
  await click("歌词设置");
  assert.equal(await stage.getByLabel("起唱倒计时").inputValue(), "10");
  assert.equal(await stage.getByLabel("控制栏隐藏").inputValue(), "0");
  await click("恢复样式");
  assert.equal(await stage.getByLabel("起唱倒计时").inputValue(), "5");
  assert.equal(await stage.getByLabel("控制栏隐藏").inputValue(), "3");
  await click("视频下方");
  await click("青绿");
  await stage.getByLabel("字号").press("ArrowRight");
  await click("完成");
  await p.screenshot({ path: ".test-ktv-below.png" });
  assert.equal(await p.getByText("KTV 模式").count(), 0);
  await p.waitForFunction(() => !!document.fullscreenElement);
  await click("退出全屏");
  await p.waitForFunction(() => !document.fullscreenElement);
  await click("全屏播放");
  await p.waitForFunction(() => !!document.fullscreenElement);
  await p.keyboard.press("Space");
  await p.waitForFunction(() => !document.querySelector("audio").paused);
  await p.locator(".ktv.idle").waitFor();
  await p.mouse.move(320, 240);
  await p.keyboard.press("Space");
  await p.waitForFunction(() => document.querySelector("audio").paused);
  for (const [width, height] of [
    [375, 812],
    [812, 375],
  ]) {
    await p.setViewportSize({ width, height });
    await p.screenshot({ path: ".test-ktv-" + width + ".png" });
    assert(
      await stage.evaluate(
        (el) =>
          el.clientWidth >= el.scrollWidth &&
          el.clientHeight >= el.scrollHeight,
      ),
    );
  }
  await p.keyboard.press("Escape");
  await p.locator(".ktv").waitFor({ state: "detached" });
  assert(await original.evaluate((a) => a.isConnected));
  await p.keyboard.press("f");
  await p.waitForFunction(() => !!document.fullscreenElement);
  await p.evaluate(() => document.exitFullscreen());
  await stage.locator(".ktvHead").waitFor({ state: "detached" });
  await stage.evaluate((el) => {
    el.requestFullscreen = () => Promise.reject(new Error("denied"));
  });
  await click("全屏播放");
  await p.getByText(/浏览器未允许全屏/).waitFor();
  await click("退出 KTV");
  await click("全屏播放");
  await p.getByText(/浏览器未允许全屏/).waitFor();
  await p.keyboard.press("Escape");
  await stage.locator(".ktvHead").waitFor({ state: "detached" });
  assert.deepEqual(errors, []);
  console.log(
    "PASS KTV playback, keyboard, full screen, lyrics, settings, mobile and idle",
  );
} finally {
  await browser.close();
}
