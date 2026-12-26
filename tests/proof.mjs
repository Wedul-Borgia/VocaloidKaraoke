import { melody } from "../src/features/player/audio.ts";
import { resolveObjectURL } from "node:buffer";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1340, height: 920 } });
  p.setDefaultTimeout(10000);
  p.on("pageerror", console.error);
  await p.goto(process.env.TEST_URL || "http://127.0.0.1:5173/");
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await click("开始练习");
  await p.locator(".lyricTool input[type=file]").setInputFiles({
    name: "song.lrc",
    mimeType: "text/plain",
    buffer: Buffer.from(
      "[00:01]二人 寄り添った\n[00:04]二人きり\n[00:06]一人 二人三脚 十二人",
    ),
  });
  await click("加入当前版本");
  await p.getByText(/已加入 3 句/).waitFor();
  const list = p.locator(".list button");
  await list.nth(0).locator("rt").first().waitFor();
  assert.deepEqual(await list.nth(0).locator("rt").allTextContents(), [
    "ふたり",
    "よ",
    "そ",
  ]);
  assert.deepEqual(await list.nth(2).locator("rt").allTextContents(), [
    "ひとり",
    "ににんさんきゃく",
    "じゅう",
    "に",
    "にん",
  ]);
  await list.nth(0).click();
  await click("编辑模式");

  await p
    .locator(".lyrics ruby")
    .first()
    .locator('[data-offset="0"]')
    .first()
    .click();
  const input = p.getByLabel("平假名读音");
  assert.equal(await input.inputValue(), "ふたり");
  await click("ににん");
  await click("保存本处");
  await p.locator(".lyrics rt").filter({ hasText: "ににん" }).waitFor();
  await click("撤销");
  await p.locator(".lyrics rt").filter({ hasText: "ふたり" }).waitFor();
  await click("重做");
  await click("ふたり");
  await p.locator(".rubyEditor summary").first().click();
  const url = melody();
  await p.getByLabel("选择波形音频").setInputFiles({
    name: "sample.wav",
    mimeType: "audio/wav",
    buffer: Buffer.from(await resolveObjectURL(url).arrayBuffer()),
  });
  URL.revokeObjectURL(url);
  await p.locator(".rubyEditor canvas").click();
  await p.getByLabel("音拍开始时间").press("d");
  await click("应用到本版同词 · 2 处");
  await p.getByText("已更新 2 处").waitFor();
  assert.equal(
    await p.locator(".lyrics rt").first().locator("span").count(),
    3,
  );
  await p.screenshot({ path: ".test-proof.png" });
  await click("导出 LRC");
  const download = p.waitForEvent("download");
  await click("导出 Ruby");
  assert.match((await download).suggestedFilename(), /-Ruby\.lrc$/);
  await click("练歌模式");
  assert.equal(await list.nth(1).locator("rt").first().textContent(), "ふたり");
  await p.reload();
  await click("继续练习");
  await click("编辑模式");

  await p.getByLabel("检查项目").selectOption("手动");
  await p.getByLabel("校对 二人", { exact: true }).first().waitFor();
  assert.equal(await p.getByLabel("校对 二人", { exact: true }).count(), 2);
  await p.setViewportSize({ width: 375, height: 850 });
  await click("校对 二人");
  assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  console.log("Ruby corrections OK");
} finally {
  await browser.close();
}
