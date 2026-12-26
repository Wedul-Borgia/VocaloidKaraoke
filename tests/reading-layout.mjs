import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  p.setDefaultTimeout(6000);
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const heading = (name) =>
    p.locator(".readingHeading").filter({ hasText: name });
  const rows = p.locator(".wordRow");
  await p.goto("http://127.0.0.1:5173/");
  await click("开始练习");
  await click("学习模式");
  await rows.first().waitFor();
  assert.equal(await p.locator(".study .studyTabs").count(), 0);
  const before = await rows.count();
  await p.getByLabel("隐藏助词").check();
  assert((await rows.count()) < before);
  await click("精读 駅");
  assert.equal(await p.locator(".wordCard .readDetail").count(), 1);
  await p.mouse.click(3, 220);
  await p.locator(".wordCard").waitFor({ state: "detached" });
  await click("精读 駅");
  await p.keyboard.press("Escape");
  await p.locator(".wordCard").waitFor({ state: "detached" });
  await click("收藏 駅");
  await p.getByRole("button", { name: "取消收藏 駅" }).waitFor();
  await heading("语法解析").click();
  await heading("整句精读").click();
  await click("下一句");
  await p.getByRole("button", { name: "精读 追いかけて" }).waitFor();
  assert.equal(
    await heading("语法解析").getAttribute("aria-expanded"),
    "false",
  );
  assert(await p.getByLabel("隐藏助词").isChecked());
  await click("精读 追いかけて");
  assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  await p.locator(".wordCard .termBody").evaluate((card) => {
    card.scrollTop = card.scrollHeight;
    window.scrollTo(0, document.body.scrollHeight);
  });
  const video = await p.locator(".screen").boundingBox();
  const card = await p.locator(".wordCard").boundingBox();
  const nav = await p.locator("nav").boundingBox();
  assert(video.y >= 0 && video.y + video.height <= card.y);
  assert(video.y >= nav.y + nav.height);
  assert(card.y + card.height <= p.viewportSize().height);
  await click("关闭词卡");
  await click("生词本");
  await p.locator(".wordBook summary").first().click();
  await click("标为掌握");
  await p.locator(".wordBook article .link").first().click();
  await rows.first().waitFor();
  await p.getByLabel("仅看未掌握").check();
  assert.equal(
    await p.getByRole("button", { name: "精读 駅", exact: true }).count(),
    0,
  );
  await p.reload();
  await click("继续练习");
  await click("学习模式");
  await rows.first().waitFor();
  assert(await p.getByLabel("仅看未掌握").isChecked());
  assert.equal(
    await heading("整句精读").getAttribute("aria-expanded"),
    "false",
  );
  console.log("PASS integrated reading, filters, bookmarks and preferences");
} finally {
  await browser.close();
}
