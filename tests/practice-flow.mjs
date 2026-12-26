import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  p.setDefaultTimeout(8500);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const button = (name) => p.getByRole("button", { name, exact: true });
  const click = (name) => button(name).click();
  const list = p.locator(".singingRoom .list");
  const audio = p.locator("audio");
  await p.goto("http://127.0.0.1:5173/");
  await click("开始练习");
  await list.waitFor();
  await p.locator(".nextCaption").filter({ hasText: "夕焼" }).waitFor();
  const text = (selector) =>
    p.locator(selector).evaluate((el) => {
      const copy = el.cloneNode(true);
      copy.querySelectorAll("rt").forEach((rt) => rt.remove());
      return copy.textContent;
    });
  assert.equal(await text(".nextCaption"), "夕焼けを追いかけて");
  await list.locator("button").first().focus();
  await p.keyboard.press("ArrowDown");
  assert(
    await list
      .locator("button")
      .nth(1)
      .evaluate((el) => document.activeElement === el),
  );
  assert.equal(await audio.evaluate((a) => a.currentTime), 0);
  const reveals = (selector = ".jpCaption") =>
    p.locator(selector).evaluate((row) =>
      row
        .getAnimations({ subtree: true })
        .filter(
          (a) =>
            !a.effect.target.closest("rt") && a.effect.getKeyframes()[0].filter,
        )
        .map((a) => {
          const { delay, duration, easing } = a.effect.getTiming();
          const [start, end] = a.effect.getKeyframes();
          return {
            delay,
            duration,
            easing,
            from: [start.transform, start.filter],
            to: [end.transform, end.filter],
          };
        }),
    );
  await p.emulateMedia({ reducedMotion: "no-preference" });
  await p.keyboard.press("c");
  await p.locator(".preview .translation").waitFor();
  assert.equal(await text(".current .translation"), "车站的钟响了");
  assert.equal(await text(".preview .translation"), "追着晚霞");
  await p.keyboard.press("c");
  await p.evaluate(() => {
    document
      .querySelector(".dualCaptions")
      .addEventListener("transitionrun", (e) => {
        if (e.propertyName === "translate") e.target.dataset.moved = "true";
      });
  });
  const upcoming = await p.locator(".nextCaption").elementHandle();
  await click("下一句");
  assert(
    await upcoming.evaluate((el) => el.matches(".jpCaption") && el.isConnected),
  );
  assert.deepEqual(await reveals(), []);
  assert.deepEqual(
    await reveals(".nextCaption"),
    Array.from("次の街へ行こう", (_, i) => ({
      delay: i * 45,
      duration: 520,
      easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      from: ["translateY(22px)", "blur(6px)"],
      to: ["translateY(0px)", "blur(0px)"],
    })),
  );
  await p.locator('.captionSlot.current[data-moved="true"]').waitFor();
  const grade = p.locator(".ratingTarget");
  await grade.filter({ hasText: "夕焼け" }).waitFor();
  await click("跟随播放");
  await click("还会卡");
  assert.match(await p.locator(".ratedCount").innerText(), /1\s*\/\s*3/);
  await click("重唱本句");
  await p.waitForFunction(() => {
    const a = document.querySelector("audio");
    return !a.paused && a.currentTime >= 5 && a.currentTime < 6.5;
  });
  await click("暂停");
  await button("跟随播放").waitFor();
  await click("困难句连练");
  assert.equal(await p.locator(".nextCaption").count(), 0);
  await click("重唱本句");
  await button("结束连练").waitFor();
  await click("结束连练");
  await click("全屏播放");
  await click("循环");
  await p.locator(".ktvRest").filter({ hasText: "单句循环" }).waitFor();
  assert.equal(await p.locator(".ktvSlot.upcoming").count(), 0);
  await click("循环");
  await click("暂停");
  await p.locator(".ktvSlot.upcoming").waitFor();
  await p.setViewportSize({ width: 320, height: 740 });
  assert(
    await p
      .locator(".ktv .playbackButtons")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  );
  await click("中文");
  await p.locator(".singing .ktvZh").waitFor();
  await click("假名");
  assert.equal(await p.locator(".ktvSlot rt").count(), 0);
  await click("歌词设置");
  await click("完成");
  await p.waitForFunction(
    () => document.activeElement?.getAttribute("aria-label") === "歌词设置",
  );
  await click("退出 KTV");
  await p.locator(".ktv").waitFor({ state: "hidden" });
  assert.equal(await list.locator(".lineTranslation").count(), 3);
  assert(await audio.evaluate((a) => a.paused));
  for (const width of [1280, 960, 390, 320]) {
    await p.setViewportSize({ width, height: width >= 960 ? 650 : 812 });
    assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
    const panel = p.locator(".singingRoom aside.panel");
    assert(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    const rect = await list.boundingBox();
    assert(rect.height >= 125);
    if (width >= 960) assert((await button("还会卡").boundingBox()).y < 610);
  }
  await p.emulateMedia({ reducedMotion: "reduce" });
  await click("上一句");
  await grade.filter({ hasText: "駅" }).waitFor();
  assert.deepEqual(await reveals(), []);
  await p.emulateMedia({ reducedMotion: "no-preference" });
  await p.locator(".lyricTool input[type=file]").setInputFiles({
    name: "mixed.lrc",
    mimeType: "text/plain",
    buffer: Buffer.from(
      "[00:00]Hello world\n[00:05]风 Don't stop 星\n[00:10]Go now",
    ),
  });
  await click("加入当前版本");
  await click("确认覆盖");
  await list.locator("button").first().filter({ hasText: "Hello" }).waitFor();
  assert.deepEqual(
    (await reveals(".nextCaption")).map((a) => a.delay),
    [0, 45, 45, 45, 45, 45, 90, 90, 90, 90, 135],
  );
  assert.deepEqual(errors, []);
  console.log("PASS 练歌定位、连练重唱、KTV 字幕切换与焦点、窄屏布局");
} finally {
  await browser.close();
}
