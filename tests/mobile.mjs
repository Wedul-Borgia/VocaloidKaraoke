import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
  });
  p.setDefaultTimeout(8000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route("**/api/storage",r=>r.fulfill({json:{active:false}}));
  await p.goto(process.env.TEST_URL || "http://127.0.0.1:5173/");
  const tap = (name) =>
    p.getByRole("button", { name, exact: true }).first().tap();
  const layout = () =>
    p.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done(true))),
        ),
    );
  const box = (selector) => p.locator(selector).first().boundingBox();
  const resize = async (width, height) => {
    await p.setViewportSize({ width, height });
    await layout();
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      width + "px overflow",
    );
  };
  const snap = async (name) =>
    p.screenshot({
      path: ".test-v121-" + name + ".png",
      animations: "disabled",
    });
  const fits = async (selector) => {
    const r = await box(selector);
    const { width, height } = p.viewportSize();
    assert(
      r &&
        r.x >= -1 &&
        r.y >= -1 &&
        r.x + r.width <= width + 1 &&
        r.y + r.height <= height + 1,
      selector + " " + JSON.stringify(r),
    );
  };
  const viewport = await p
    .locator("meta[name=viewport]")
    .getAttribute("content");
  assert(viewport.includes("viewport-fit=cover"));
  assert(!/user-scalable=no|maximum-scale=1/.test(viewport));
  await tap("开始练习");
  await p.getByLabel("倍速").waitFor();
  await layout();
  for (const [w, h] of [
    [320, 568],
    [360, 740],
    [375, 812],
    [390, 844],
    [430, 932],
    [768, 1024],
  ]) {
    await resize(w, h);
    await fits(".modeSwitch");
    await fits(".transport");
    if (w >= 375)
      assert(
        await p
          .locator(".playbackButtons")
          .evaluate((el) => el.offsetHeight < 65),
        w + "px controls wrapped",
      );
    if (w === 390) await snap("portrait");
  }
  await resize(390, 844);
  await tap("下一句");
  await tap("学习模式");
  await p.locator(".wordRow").first().waitFor();
  await p.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await layout();
  const video = await box(".screen"),
    controls = await box(".transport");
  assert(Math.abs(controls.y - video.y - video.height) <= 2);
  await p.locator(".sentenceTokens button").first().tap();
  await p.locator(".wordCard").waitFor();
  await layout();
  await fits(".wordCard");
  const card = await box(".wordCard");
  assert(card.y + 1 >= controls.y + controls.height);
  await snap("word");
  await tap("下一个词");
  await p.locator(".wordCard").waitFor();
  for (const [w, h] of [
    [844, 390],
    [667, 375],
    [568, 320],
  ]) {
    await resize(w, h);
    await fits(".screen");
    await fits(".wordCard");
    const screen = await box(".screen"),
      reader = await box(".wordCard");
    assert(screen.x + screen.width <= reader.x, "video behind card");
    if (w === 844) await snap("landscape");
  }
  await resize(390, 844);
  await fits(".wordCard");
  await tap("关闭词卡");
  await p.evaluate(() => scrollTo(0, 0));
  await tap("练歌模式");
  await resize(667, 375);
  const bar = p.locator(".playbackButtons");
  await bar.evaluate((el) => (el.scrollLeft = el.scrollWidth));
  await fits('.playerExtras button[aria-label="全屏播放"]');
  await tap("播放器设置");
  await fits(".playerOptions");
  await tap("播放器设置");
  await resize(390, 844);
  await tap("编辑模式");
  await p.locator(".cueRow").first().waitFor();
  await resize(320, 640);
  await p.locator('.cueRow.selected [data-action="编辑"]').first().tap();
  await fits("dialog.lineForm");
  const translation = p.locator("dialog.lineForm [name=zh]");
  await translation.fill("移动端测试译文");
  await tap("保存本句");
  await p.locator("dialog.lineForm").waitFor({ state: "hidden" });
  await p.locator('.cueRow.selected [data-action="编辑"]').first().tap();
  assert.equal(await translation.inputValue(), "移动端测试译文");
  await tap("关闭句子编辑");
  await tap("我的曲库");
  await tap("添加歌曲");
  const name = p.locator("dialog [name=name]");
  await name.fill("未提交的文字");
  assert.equal(
    await name.evaluate((el) => getComputedStyle(el).fontSize),
    "16px",
  );
  // Simulate visual-viewport-only keyboard geometry, without hitting a real IME.
  await p.evaluate(() => {
    Object.defineProperty(visualViewport, "height", {
      configurable: true,
      value: 354,
    });
    visualViewport.dispatchEvent(new Event("resize"));
  });
  await p.waitForSelector("html[data-keyboard-inset]");
  const exposed = (field) =>
    field.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return (
        r.top >= 0 &&
        r.bottom <= 354 &&
        document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === el
      );
    });
  assert(await exposed(name), "song name hidden");
  const alias = p.locator("dialog [name=alias]");
  await alias.focus();
  await layout();
  assert(await exposed(alias), "alias hidden");
  const save = await box("dialog .modalActions .primary");
  assert(save.y + save.height <= 354, "keyboard covers save");
  assert.equal(await name.inputValue(), "未提交的文字");
  await p.evaluate(() => {
    delete visualViewport.height;
    visualViewport.dispatchEvent(new Event("resize"));
  });
  await p.waitForSelector("html[data-keyboard-inset]", { state: "detached" });
  await tap("取消");
  assert.deepEqual(errors, []);
  console.log(
    "PASS touch navigation, pinned transport, portrait and landscape cards, editing and keyboard geometry",
  );
} finally {
  await b.close();
}
