import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 768 },
  });
  page.setDefaultTimeout(6000);
  const button = (name) =>
    page.getByRole("button", { name, exact: true }).first();
  const click = (name) => button(name).click();
  const card = page.locator(".wordCard");
  const sentence = page.locator(".studySentence");
  const audio = page.locator("audio");
  const calls = [];
  let complete;
  const slow = new Promise((resolve) => {
    complete = resolve;
  });
  await page.route("**/api/dictionary", async (route) => {
    const input = route.request().postDataJSON();
    calls.push(input);
    if (input.base === "駅") await slow;
    await route.fulfill({ json: { entry: { meaning: input.base + "释义" } } });
  });
  await page.route("**/api/storage",r=>r.fulfill({json:{active:false}}));
  await page.goto("http://127.0.0.1:5173/");
  await click("开始练习");
  await click("学习模式");
  await click("精读 駅");
  await card.waitFor();
  assert(await sentence.isVisible());
  const box = await sentence.boundingBox();
  assert(box.y + box.height <= (await card.boundingBox()).y);
  await Promise.all([page.waitForRequest("**/api/dictionary"), click("Jisho")]);
  await click("時計");
  assert.equal(calls.length, 1);
  await click("Jisho");
  await card.getByText("時計释义").waitFor();
  complete();
  await page.waitForFunction(() => document.querySelector("audio").paused);
  assert.match(await card.innerText(), /時計释义/);
  assert.deepEqual(calls, [
    { base: "駅", source: "Jisho" },
    { base: "時計", source: "Jisho" },
  ]);
  await click("時計");
  await page.waitForFunction(() => !document.querySelector("audio").paused);
  await click("下一个词");
  await card.locator("h2").filter({ hasText: "が" }).waitFor();
  assert.equal(await card.locator(".lookupPreview").count(), 0);
  await page.keyboard.press("Escape");
  await card.waitFor({ state: "hidden" });
  await click("锁定本句");
  await audio.evaluate((a) => {
    a.currentTime = 6;
  });
  await page.locator(".jpCaption").filter({ hasText: "夕焼" }).waitFor();
  await page.locator(".nextCaption").filter({ hasText: "次" }).waitFor();
  assert.match(await sentence.innerText(), /駅/);
  await click("恢复跟随");
  await sentence.filter({ hasText: "夕焼" }).waitFor();
  await click("听整句");
  await page.waitForFunction(() => !document.querySelector("audio").paused);
  await click("停止整句");
  await page.waitForFunction(() => document.querySelector("audio").paused);
  await click("听整句");
  await click("精读 追いかけて");
  await page.waitForFunction(() => document.querySelector("audio").paused);
  assert(await audio.evaluate((a) => a.currentTime >= 5 && a.currentTime < 10));
  await click("关闭词卡");
  await click("循环本句");
  await button("停止循环").waitFor();
  await click("停止循环");
  await click("上一句");
  await card.waitFor({ state: "hidden" });
  assert.match(await sentence.innerText(), /駅/);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await click("駅");
  await card.waitFor();
  const video = await page.locator(".screen").boundingBox();
  assert(video.y + video.height <= (await card.boundingBox()).y);
  await click("切换至 時計");
  await card.locator("h2").filter({ hasText: "時計" }).waitFor();
  await page.keyboard.press("ArrowDown");
  await card.locator("h2").filter({ hasText: "が" }).waitFor();
  await page.keyboard.press("ArrowUp");
  await card.locator("h2").filter({ hasText: "時計" }).waitFor();
  await page.keyboard.press("Escape");
  await page.waitForFunction(
    () => document.activeElement?.getAttribute("aria-label") === "駅",
  );
  console.log(
    "PASS 手机切词、键盘与焦点恢复、连续查词、迟到响应隔离、重播、切词、锁句、跟随、整句试听与循环",
  );
} finally {
  await browser.close();
}
