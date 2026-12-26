import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 820 },
    reducedMotion: "no-preference",
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(7000);
  const button = (name) =>
    page.getByRole("button", { name, exact: true }).first();
  const click = (name) => button(name).click();
  const frame = () =>
    page.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done(true))),
        ),
    );
  const fit = async (selector, pseudo = "::before") => {
    const el = page.locator(selector);
    await el.waitFor();
    await el.evaluate(async (e) => {
      await Promise.allSettled(
        e.getAnimations({ subtree: true }).map((a) => a.finished),
      );
    });
    const result = await el.evaluate((el, pseudo) => {
      const s = getComputedStyle(el, pseudo);
      const target = el.querySelector(
        "[aria-pressed=true],[aria-current=page]",
      );
      const m = new DOMMatrixReadOnly(s.transform);
      return [
        Math.abs(target.offsetLeft - m.e),
        Math.abs(target.offsetWidth - m.a * parseFloat(s.width)),
      ];
    }, pseudo);
    assert(
      result.every((n) => n < 1),
      selector + " " + result,
    );
  };
  const still = async (selector) =>
    assert.equal(
      await page
        .locator(selector)
        .evaluate((e) => e.getAnimations({ subtree: true }).length),
      0,
      selector,
    );
  const url = process.env.TEST_URL || "http://127.0.0.1:5173/";
  await page.goto(url);
  await button("我的曲库").waitFor();
  await page.evaluate(() => {
    window.tracks = [];
    document.addEventListener("transitionrun", (e) => {
      if (e.propertyName === "transform" && e.pseudoElement)
        window.tracks.push([
          e.target.className || e.target.tagName,
          e.pseudoElement,
        ]);
    });
  });
  await click("我的曲库");
  await fit(".bar nav", "::after");
  await fit(".collectionTabs", "::after");
  const filters = page.locator(".collectionTabs button");
  await filters.nth(1).click();
  await fit(".collectionTabs", "::after");
  assert(
    await page.evaluate(() =>
      window.tracks.some(([name]) => name === "collectionTabs"),
    ),
  );
  await filters.nth(1).press("Home");
  await still(".collectionTabs");
  await fit(".collectionTabs", "::after");
  await click("封面视图");
  const first = page.locator(".albumGrid .cover").first();
  await first.waitFor();
  const interrupt = await page.evaluate(async () => {
    const cover = document.querySelector(".albumGrid .cover");
    const before = cover.getAnimations();
    document.querySelector('.viewSwitch button[aria-label="列表视图"]').click();
    await new Promise((done) => requestAnimationFrame(done));
    const next = cover.getAnimations();
    return {
      count: next.length,
      canceled: before.every((a) => a.playState === "idle"),
      duration: next[0]?.effect.getTiming().duration,
    };
  });
  assert.deepEqual(interrupt, { count: 1, canceled: true, duration: 200 });
  await button("列表视图").press("ArrowRight");
  await page.locator(".albumGrid").waitFor();
  await still(".albumGrid .cover");
  await click("设置");
  await click("精读显示");
  await fit(".prefTabs");
  await page.screenshot({
    path: ".test-v120-settings.png",
    animations: "disabled",
  });
  await button("精读显示").press("ArrowRight");
  await still(".settingsDialog");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+k");
  await page.locator(".songFinder").waitFor();
  await still(".songFinder");
  await page.keyboard.press("Escape");
  await click("练习手帐");
  await click("待复习");
  await fit(".reviewTabs");
  await button("待复习").press("End");
  await still(".reviewTabs");
  await page.setViewportSize({ width: 320, height: 720 });
  await fit(".reviewTabs");
  await fit(".bar nav", "::after");
  await page.setViewportSize({ width: 1366, height: 820 });
  await click("我的曲库");
  await page.locator(".songEntry .song").first().click();
  await page.locator(".nextCaption").waitFor();
  await click("下一句");
  const incoming = page.locator(".nextCaption");
  assert(
    await incoming.evaluate((row) =>
      row
        .getAnimations({ subtree: true })
        .some((a) => a.effect.getTiming().duration === 520),
    ),
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  await frame();
  await still(".nextCaption");
  await click("学习模式");
  await fit(".modeSwitch");
  await still(".modeSwitch");
  await page.locator(".sentenceTokens").waitFor();
  await click("设置");
  await click("快捷键");
  await still(".settingsDialog");
  await click("关闭设置");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await click("练歌模式");
  await fit(".modeSwitch");
  await page.screenshot({
    path: ".test-v120-room.png",
    animations: "disabled",
  });
  assert.deepEqual(errors, []);

  const phone = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 360, height: 760 },
  });
  phone.setDefaultTimeout(6500);
  await phone.goto(url);
  await phone.getByRole("navigation").getByText("练习手帐").tap();
  const tabs = phone.locator(".reviewTabs");
  await tabs.getByText("待复习").tap();
  await tabs.getByText("我的翻唱").tap();
  await tabs.getByText("全部记录").tap();
  await tabs.evaluate((e) =>
    Promise.allSettled(
      e.getAnimations({ subtree: true }).map((a) => a.finished),
    ),
  );
  assert.equal(
    await tabs.getByText("全部记录").getAttribute("aria-pressed"),
    "true",
  );
  assert(await phone.evaluate(() => document.body.scrollWidth <= innerWidth));
  await phone.screenshot({
    path: ".test-v120-mobile.png",
    animations: "disabled",
  });
  console.log(
    "PASS pointer indicators, grid interruption, keyboard, reduced motion, live caption cancellation, touch and widths",
  );
} finally {
  await browser.close();
}
