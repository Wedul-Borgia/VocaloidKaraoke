import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 950 } });
  p.setDefaultTimeout(6500);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const button = (name) => p.getByRole("button", { name, exact: true });
  const click = (name) => button(name).click();
  const audio = p.locator("audio");
  const position = () => audio.evaluate((a) => a.currentTime);
  await p.route("**/api/storage",r=>r.fulfill({json:{active:false}}));
  await p.goto("http://127.0.0.1:5173/");
  await click("开始练习");
  await button("播放").waitFor();
  assert(await button("困难句连练").isDisabled());
  for (const grade of ["还会卡", "能跟唱", "已唱顺"]) {
    await click(grade);
    assert.equal(await button(grade).getAttribute("aria-pressed"), "true");
    await click(grade);
    assert.equal(await button(grade).getAttribute("aria-pressed"), "false");
    assert(!(await p.locator(".list .active").innerText()).includes(grade));
  }
  await click("还会卡");
  await click("还会卡");
  assert.equal(await button("片段笔记").count(), 0);
  await click("还会卡");
  await click("能跟唱");
  await click("能跟唱");
  await click("练习手帐");
  assert.equal(await p.locator("main .song").count(), 0);
  await click("待复习");
  assert.equal(await p.locator("main .song").count(), 0);
  await p.reload();
  await click("继续练习");
  assert(await button("困难句连练").isDisabled());
  await click("还会卡");
  await click("下一句");
  assert.equal(await position(), 5);
  assert(await audio.evaluate((a) => a.paused));
  await p.keyboard.press("ArrowRight");
  assert.equal(await position(), 10);
  await click("还会卡");
  await p.getByRole("button", { name: "播放器设置" }).click();
  await click("提前 100 ms");
  await p.getByRole("button", { name: "播放器设置" }).click();
  await click("困难句连练");
  await button("暂停").waitFor();
  assert.equal(await p.locator(".list button").count(), 2);
  await click("已唱顺");
  assert.equal(await p.locator(".list button").count(), 2);
  await audio.evaluate((a) => (a.currentTime = 4.95));
  await p.waitForFunction(
    () => document.querySelector("audio").currentTime >= 9.89,
  );
  await click("暂停");
  await click("上一句");
  assert.equal(await position(), 0);
  await click("下一句");
  assert.equal(await position(), 9.9);
  await click("播放");
  await audio.evaluate((a) => (a.currentTime = 14.96));
  await p.getByText("本轮完成 · 2 句").waitFor();
  await button("播放").waitFor();
  assert.equal(await position(), 9.9);
  assert.match(await button("困难句连练").innerText(), /1/);
  await click("困难句连练");
  await click("结束连练");
  await button("播放").waitFor();
  await p.evaluate(() => document.activeElement.blur());
  await p.keyboard.press("r");
  await button("暂停").waitFor();
  assert.equal(await button("循环").getAttribute("aria-pressed"), "true");
  await p.keyboard.press("r");
  await p.keyboard.press("Space");
  await button("播放").waitFor();
  await p.keyboard.press("c");
  await click("播放器设置");
  assert.equal(await button("中文").getAttribute("aria-pressed"), "true");
  await click("播放器设置");
  await click("查找歌词");
  await p.getByLabel("歌名或歌手").press("c");
  await click("播放器设置");
  assert.equal(await button("中文").getAttribute("aria-pressed"), "true");
  await click("播放器设置");
  await click("关闭歌词工具");
  await p.screenshot({ path: ".test-practice18.png" });
  for (const width of [320, 390, 768]) {
    await p.setViewportSize({ width, height: 820 });
    await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const box = await p.locator(".screen").boundingBox();
    assert(box.y >= 0 && box.y + box.height < 820);
    assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  }
  const longLyrics = Array.from(
    { length: 15 },
    (_, i) => "[00:" + String(i).padStart(2, "0") + "]テスト" + i,
  ).join("\n");

  await p.locator(".lyricTool input[type=file]").setInputFiles({
    name: "lines.lrc",
    mimeType: "text/plain",
    buffer: Buffer.from(longLyrics),
  });
  await click("加入当前版本");
  await click("确认覆盖");
  await p.locator(".list button").nth(14).waitFor();
  await click("跟随播放");
  await p.locator(".list").evaluate((list) => (list.scrollTop = 0));
  await audio.evaluate((a) => (a.currentTime = 13));
  await p.locator(".list .active").filter({ hasText: "テスト13" }).waitFor();
  assert.equal(await p.locator(".list").evaluate((list) => list.scrollTop), 0);
  await click("恢复跟随");
  await p.waitForFunction(() => document.querySelector(".list").scrollTop > 0);
  await audio.evaluate((a) => (a.currentTime = 7));
  await p.locator(".list .active").filter({ hasText: "テスト7" }).waitFor();
  await p.waitForFunction(() => {
    const rect = (sel) => document.querySelector(sel).getBoundingClientRect();
    const row = rect(".list .active"),
      list = rect(".list");
    return Math.abs(row.top + row.height / 2 - list.top - list.height / 2) < 3;
  });
  await p.locator(".list").dispatchEvent("wheel", { deltaY: 100 });
  await click("恢复跟随");
  assert.deepEqual(errors, []);
  console.log(
    "PASS drill, calibrated boundaries, grading, shortcuts, loop and mobile",
  );
} finally {
  await browser.close();
}
