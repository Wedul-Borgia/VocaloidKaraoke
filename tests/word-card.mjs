import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1350, height: 900 } });
  p.setDefaultTimeout(6000);
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();

  const calls = [];
  await p.route("**/api/dictionary", (r) => {
    const { base, source } = r.request().postDataJSON();
    assert.equal(base, "駅");
    calls.push(source);
    return r.fulfill({
      json: { entry: { reading: "えき", meaning: source + "临时结果" } },
    });
  });
  await p.goto("http://127.0.0.1:5173/");
  await click("开始练习");
  await click("学习模式");
  await click("精读 駅");
  const card = p.locator(".wordCard");
  assert.equal(await card.locator("textarea").count(), 0);
  assert.equal(calls.length, 0);
  for (const name of ["有道", "Jisho", "Weblio"]) {
    await click(name);
    await card.getByText(new RegExp(name + "临时结果")).waitFor();
    await click(name);
    assert.equal(await card.locator(".lookupPreview").count(), 0);
  }
  await click("有道");
  await card.getByText(/有道临时结果/).waitFor();
  await click("收藏单词");
  await card.getByRole("button", { name: "已收藏" }).waitFor();
  assert(await card.isVisible());
  await click("关闭词卡");
  await click("精读 駅");
  assert(!/临时结果/.test(await card.innerText()));
  await click("关闭词卡");
  await click("生词本");
  await p.locator(".wordBook summary").first().click();
  assert(!/临时结果/.test(await p.locator(".wordBook").innerText()));
  console.log("PASS 词典临时查询与收藏隔离");
} finally {
  await browser.close();
}
