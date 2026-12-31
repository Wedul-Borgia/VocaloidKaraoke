import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { sample } from "../src/domain/model.ts";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1366, height: 800 } });
  p.setDefaultTimeout(8000);
  await p.route("**/api/storage", (r) =>
    r.fulfill({ json: { active: false } }),
  );
  await p.goto(process.env.TEST_URL || "http://127.0.0.1:5173/");
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await click("我的曲库");
  const songs = Array.from({ length: 125 }, (_, i) => {
    const s = sample(),
      v = s.versions[0],
      id = String(10000000000 + i);
    s.id = "fixture" + i;
    s.name = "ガラス" + i;
    v.key = "yt:" + id;
    v.url = "https://youtu.be/" + id;
    v.visited = 200 - i;
    return s;
  });
  await p
    .getByLabel("导入曲库")
    .setInputFiles({
      name: "test.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ version: 1, songs })),
    });
  await click("只加新歌");
  const rows = p.locator(".songEntry");
  const page = p.getByLabel("跳转曲库页码").first();
  await page.waitFor();
  assert.equal(await rows.count(), 60);
  await click("下一页");
  await click("封面视图");
  assert.equal(await page.inputValue(), "2");
  await p.setViewportSize({ width: 360, height: 800 });
  await page.selectOption("3");
  assert.equal(await rows.count(), 6);
  assert.ok(
    await p
      .locator(".catalogPager")
      .first()
      .evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
  );
  const search = p.getByLabel("搜索曲库");
  await search.fill("がらす124");
  await rows.filter({ hasText: "ガラス124" }).waitFor();
  assert.equal(await rows.count(), 1);
  await search.fill("ｶﾞﾗｽ");
  assert.equal(await page.inputValue(), "1");
  await p
    .locator(".catalogPager")
    .last()
    .getByRole("button", { name: "下一页" })
    .click();
  assert.equal(await page.inputValue(), "2");
  console.log(
    "PASS 125 songs, pagination, view switching, mobile width, kana search",
  );
} finally {
  await browser.close();
}
