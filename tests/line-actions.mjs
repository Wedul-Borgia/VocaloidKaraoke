import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage();
  p.setDefaultTimeout(8000);
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await p.goto("http://127.0.0.1:5173/");
  await click("开始练习");
  await click("编辑模式");
  const rows = p.locator(".cueRow");

  for (const [direction, time, index] of [
    ["在前面插入", "00:02.500", 1],
    ["在后面插入", "00:07.500", 2],
  ]) {
    await rows.nth(1).locator('[data-action="插入"]').click();
    await click(direction);
    await p.getByLabel("日文原句").fill("テスト");
    await click("保存新句");
    await click("仍要插入");
    await rows.nth(3).waitFor();
    assert.equal(await rows.nth(index).locator("time").innerText(), time);
    await click("撤销");
    assert.equal(await rows.count(), 3);
  }
  await rows.first().locator('[data-action="编辑"]').click();
  await p.locator(".ktvCuts summary").click();
  await p.locator(".ktvCuts button").nth(5).click();
  await click("保存本句");
  await p.getByText("已保存", { exact: true }).waitFor();
  assert.equal(await rows.count(), 3);
  await p.reload();
  await click("继续练习");
  await click("全屏播放");
  await p.locator(".ktvSlot.upcoming").filter({ hasText: "鳴" }).waitFor();
  assert(!(await p.locator(".ktvSlot.singing").textContent()).includes("鳴"));
  console.log("PASS insert before and after, undo, KTV breaks and reload");
} finally {
  await browser.close();
}
