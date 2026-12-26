import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage({ viewport: { width: 1350, height: 900 } });
  p.setDefaultTimeout(12000);
  p.on("pageerror", console.error);

  await p.goto(process.env.TEST_URL || "http://127.0.0.1:5173/");
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await click("开始练习");
  await p.locator(".lyricTool input[type=file]").setInputFiles({
    name: "song.lrc",
    mimeType: "text/plain",
    buffer: Buffer.from(
      "[00:01]約束 契り 初夏の風がつつむ\n[00:04]カナだけ ABC",
    ),
  });
  await p.getByText("加入当前版本", { exact: true }).click();
  await p.getByText(/已加入 2 句/).waitFor();
  await p.locator(".list button").nth(0).click();
  const readings = async () =>
    p
      .locator(".lyrics ruby")
      .evaluateAll((els) =>
        els.map((el) => [
          el.firstChild.textContent,
          el.querySelector("rt").textContent,
        ]),
      );
  await p.locator(".lyrics rt").first().waitFor();
  console.log(await readings());
  assert.deepEqual(await readings(), [
    ["約束", "やくそく"],
    ["契", "ちぎ"],
    ["初夏", "しょか"],
    ["風", "かぜ"],
  ]);
  assert.equal(await p.locator(".list button").nth(1).locator("rt").count(), 0);
  await p.locator(".lyrics").screenshot({ path: ".test-kana.png" });
  await click("播放器设置");
  await click("假名");
  assert.equal(await p.locator("rt").count(), 0);
  await click("假名");
  await p.setViewportSize({ width: 390, height: 844 });
  assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  await p.locator(".lyrics").screenshot({ path: ".test-kana-mobile.png" });
  await click("编辑模式");
  await p.locator('.cueRow [data-action="编辑"]').first().click();
  await p.locator("[name=kana]").fill("やくそく ちぎり しょかのかぜがつつむ");
  await click("保存本句");
  await p.getByText("已保存", { exact: true }).waitFor();
  await p.reload();
  await click("继续练习");
  await p.locator(".list button").nth(0).click();
  assert.equal((await readings())[1][1], "ちぎ");
  console.log("PASS");
} finally {
  await b.close();
}
