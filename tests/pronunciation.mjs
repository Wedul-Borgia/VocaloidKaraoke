import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { join } from "node:path";
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage({
    viewport: { width: 1440, height: 900 },
    hasTouch: true,
  });
  const errors = [],
    requests = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("request", (r) => {
    if (r.url().includes("/api/study")) requests.push(r.url());
  });
  p.setDefaultTimeout(15000);
  const btn = (name) => p.getByRole("button", { name, exact: true }).first();
  const click = (name) => btn(name).click();
  const dialog = p.locator("dialog.fragmentModal");
  const shot = async (name, el = dialog) => {
    if (process.env.VOICE_SHOTS)
      await el.screenshot({
        path: join(process.env.VOICE_SHOTS, name + ".png"),
      });
  };
  const audio = p.locator(".screen audio");
  const cells = dialog.locator(".voiceStrip button");
  await p.goto(process.env.TEST_URL || "http://127.0.0.1:5173/", {
    timeout: 60000,
  });
  await click("开始练习");
  await p.waitForFunction(
    () => document.querySelector(".screen audio")?.duration > 0,
  );
  await p.getByLabel("倍速", { exact: true }).selectOption("1.25");
  await click("拆练");
  await click("发音与节奏");
  await cells.first().waitFor();
  assert.equal(
    (await cells.locator("span").allTextContents()).join(""),
    "えきのとけいがなる",
  );
  await cells.nth(5).click();
  await dialog.getByText(/长音提示/).waitFor();
  await btn("原唱跟读").waitFor();
  await shot("voice");
  await click("遮住假名");
  assert.ok(
    (await cells.locator("span").allTextContents()).every((t) => t === "•"),
  );
  await click("显示假名");
  await click("返回拆练");
  const glyph = dialog.locator("[data-char]");
  await glyph.nth(2).click();
  await glyph.nth(3).click();
  await click("发音与节奏");
  await cells.first().waitFor();
  assert.equal(
    (await cells.locator("span").allTextContents()).join(""),
    "とけい",
  );
  await click("0.5×");
  await click("原唱跟读");
  await p.waitForFunction(
    () => !document.querySelector(".screen audio").paused,
  );
  assert.equal(await audio.evaluate((a) => a.playbackRate), 0.5);
  await cells.nth(1).locator("span").waitFor();
  await p.waitForFunction(
    () =>
      document
        .querySelectorAll(".voiceStrip button")[1]
        ?.getAttribute("aria-current") === "step",
  );
  await click("停止训练");
  await click("1×");
  await click("跟拍练习");
  const pad = dialog.locator(".voicePad");
  await pad.getByText(/预备/).waitFor();
  assert.equal(await audio.evaluate((a) => a.paused), true);
  await pad.getByText(/打拍/).waitFor();
  await p.keyboard.press("Space");
  for (const n of [1, 2]) {
    await p.waitForFunction(
      (i) =>
        document
          .querySelectorAll(".voiceStrip button")
          [i]?.getAttribute("aria-current") === "step",
      n,
    );
    if (n === 1) await pad.tap();
    else await p.keyboard.press("Space");
  }
  await dialog.locator(".voiceResult").waitFor();
  const result = await dialog.locator(".voiceResult").innerText();
  console.log(result);
  assert.match(result, /跟上 [1-3] \/ 3 拍/);
  await shot("voice-result");
  await click("再练一轮");
  await p.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert.deepEqual(
    await audio.evaluate((a) => [a.paused, a.playbackRate, a.currentTime]),
    [true, 1.25, 0],
  );
  await p.setViewportSize({ width: 390, height: 844 });
  await click("学习模式");
  await btn("拆练").tap();
  await btn("发音与节奏").tap();
  await cells.first().waitFor();
  await shot("voice-mobile", p);
  assert.ok(
    await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  );
  await btn("原唱跟读").tap();
  await btn("返回拆练").tap();
  await btn("退出拆练").tap();
  assert.ok(await audio.evaluate((a) => a.paused));
  assert.deepEqual(errors, []);
  assert.deepEqual(requests, []);
  console.log(
    "PASS kana, special sounds, mask, clip playback, touch and keyboard rhythm, cleanup, mobile study",
  );
} finally {
  await b.close();
}
