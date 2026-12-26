import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 820 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(6000);
  const button = (name) =>
    page.getByRole("button", { name, exact: true }).first();
  const click = (name) => button(name).click();
  await page.goto(process.env.TEST_URL || "http://127.0.0.1:5173/");
  await click("我的曲库");
  await click("封面视图");
  await page.locator(".albumGrid .song").waitFor();
  await page.reload();
  await click("我的曲库");
  await page.locator(".albumGrid .song").waitFor();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await click("列表视图");
  await click("封面视图");
  assert.equal(
    await page
      .locator(".albumGrid .cover")
      .first()
      .evaluate((el) => el.getAnimations().length),
    0,
  );
  for (const width of [320, 375, 768, 1280]) {
    await page.setViewportSize({ width, height: 720 });
    await page.keyboard.press("Control+k");
    const finder = page.getByRole("dialog", { name: "快速切歌" });
    await finder.waitFor();
    const box = await finder.boundingBox();
    assert(box.x >= 0 && box.x + box.width <= width);
    assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
    await page.getByLabel("查找歌曲版本").fill("no result");
    await finder.getByText(/没有匹配的版本/).waitFor();
    await page.keyboard.press("Escape");
    assert.equal(await page.getByLabel("查找歌曲版本").inputValue(), "");
    await page.keyboard.press("Escape");
    await finder.waitFor({ state: "hidden" });
  }
  await page.keyboard.press("Control+k");
  await page.getByLabel("查找歌曲版本").fill("夕暮");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await click("编辑模式");
  const rows = page.locator(".cueRow");
  await rows.first().locator('[data-action="插入"]').click();
  await page.getByLabel("日文原句").fill("テスト");
  await click("保存新句");
  await page.getByRole("alertdialog").waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("alertdialog").waitFor({ state: "hidden" });
  assert.equal(await page.getByLabel("日文原句").inputValue(), "テスト");
  await click("关闭句子编辑");
  for (const n of [2, 1]) {
    await rows.first().locator('[data-action="删除"]').click();
    await click("确认删除");
    await page.getByText("已保存", { exact: true }).waitFor();
    assert.equal(await rows.count(), n);
  }
  await page
    .locator("[data-sonner-toast]:not([data-removed=true]) button")
    .filter({ hasText: "恢复本句" })
    .last()
    .click();
  await rows.nth(1).waitFor();
  assert.equal(await rows.count(), 2);
  await click("重做");
  assert.equal(await rows.count(), 1);
  assert.deepEqual(errors, []);
  console.log(
    "PASS quick switch, persisted grid, reduced motion, nested cancel, toast restore and redo",
  );
} finally {
  await browser.close();
}
