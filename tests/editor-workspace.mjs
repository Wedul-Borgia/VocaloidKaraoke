import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(8500);
  const button = (name) => p.getByRole("button", { name, exact: true }).first();
  const click = (name) => button(name).click();
  await p.goto("http://127.0.0.1:5173/");
  await click("开始练习");
  await click("编辑模式");
  await p.locator(".cueWords rt").first().waitFor();
  const audio = p.locator("audio");
  const selected = p.locator(".cueRow.selected");
  const index = () => selected.getAttribute("data-line");
  await audio.evaluate((el) => (el.currentTime = 6.3));
  await p.locator('.cueRow[data-line="1"][data-playing]').waitFor();
  assert.equal(await index(), "0");
  const search = p.getByLabel("搜索歌词或读音");
  await search.fill("の");
  await click("定位播放句");
  assert.equal(await index(), "1");
  assert.equal(await audio.evaluate((el) => el.currentTime), 6.3);
  await selected.getByText("筛选外").waitFor();
  await search.press("Enter");
  assert.equal(await index(), "2");
  await search.press("Shift+Enter");
  assert.equal(await index(), "0");
  await click("下一个匹配");
  assert.equal(await index(), "2");
  await click("上一个匹配");
  await click("清除筛选");
  assert.equal(await p.locator(".cueRow").count(), 3);
  await click("校对 駅");
  await click("试听选词");
  await p.waitForFunction(() => !document.querySelector("audio").paused);
  await p.waitForFunction(() => document.querySelector("audio").paused);
  await click("放大时间轴");
  await click("重置时间轴缩放");
  assert.equal(
    await p.locator(".trackBody").evaluate((el) => el.style.width),
    "100%",
  );
  await p.locator(".characters .clip").nth(2).click();
  await click("定位分界");
  const boundary = await p.getByLabel("分界时间").inputValue();
  assert.equal(await p.locator(".inspector time").innerText(), boundary);
  for (const [width, height] of [
    [1440, 900],
    [960, 600],
    [390, 844],
    [320, 740],
  ]) {
    await p.setViewportSize({ width, height });
    assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
    assert(
      await p
        .locator(".cuePanel")
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
    if (width < 541) {
      const [hear, zoom] = await Promise.all([
        button("试听本句").boundingBox(),
        button("放大时间轴").boundingBox(),
      ]);
      assert.equal(hear.y, zoom.y);
      assert(
        await button("试听本句").evaluate(
          (el) => el.scrollWidth <= el.clientWidth + 1,
        ),
      );
    }
    if (width >= 941) {
      const save = await button("保存本处").boundingBox();
      const editor = await p.locator(".rubyEditor").boundingBox();
      assert(
        save.y + save.height <= editor.y + editor.height + 1,
        "保存本处应完整可见",
      );
    }
  }
  await click("关闭");
  assert(
    await p
      .locator(".cueFilters")
      .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS 播放句定位、筛选跳转、选词试听、分界定位、缩放还原与窄屏校对",
  );
} finally {
  await browser.close();
}
