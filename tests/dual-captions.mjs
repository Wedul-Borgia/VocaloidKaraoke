import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({
    viewport: { width: 1366, height: 768 },
    reducedMotion: "no-preference",
  });
  p.setDefaultTimeout(9000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error" && /same key/.test(m.text()))
      errors.push(m.text());
  });
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const captions = p.locator(".dualCaptions");
  const active = captions.locator(".jpCaption");
  const next = captions.locator(".nextCaption");
  const seek = async (t) =>
    p.locator("audio").evaluate((a, t) => (a.currentTime = t), t);
  await p.goto("http://127.0.0.1:5173/");
  await click("开始练习");
  await click("编辑模式");
  await p.locator(".cueRow").first().locator('[data-action="编辑"]').click();
  await p.locator(".ktvCuts summary").click();
  await p.locator(".ktvCuts button").nth(2).click();
  await click("保存本句");
  await p.getByText("已保存", { exact: true }).waitFor();
  await click("学习模式");
  await p.locator(".wordRow").first().waitFor();
  await next.filter({ hasText: "時計" }).waitFor();
  assert.match(await active.textContent(), /駅/);
  assert.equal(await next.locator(".canStudy").count(), 0);
  await click("循环本句");
  await click("暂停");
  await next.filter({ hasText: "時計" }).waitFor();
  await seek(4);
  await captions.locator(".loopCue").waitFor();
  assert.equal(await next.count(), 0);
  await click("停止循环");
  await next.filter({ hasText: "夕焼" }).waitFor();
  await active.locator(".sung-char").first().click();
  await p.locator(".wordCard h2").filter({ hasText: "時計" }).waitFor();
  await click("关闭词卡");
  // Seek back while the former current line is still fading away.
  for (const [time, text] of [
    [5, "夕焼"],
    [4, "時計"],
    [5, "夕焼"],
    [10, "次"],
  ]) {
    await seek(time);
    await active.filter({ hasText: text }).waitFor();
    if (time !== 4)
      assert.equal(
        await active
          .locator("[data-offset]")
          .evaluateAll((chars) =>
            chars.some((el) =>
              el.getAnimations().some((a) => a.effect.getKeyframes()[0].filter),
            ),
          ),
        false,
      );
  }
  await captions.locator(".leaving").waitFor({ state: "detached" });
  assert.equal(await captions.locator(".captionSlot").count(), 1);
  assert.deepEqual(errors, []);
  console.log(
    "PASS 双行字幕分段、单句循环、整句点词偏移、快速往返切句与尾句清理",
  );
} finally {
  await browser.close();
}
