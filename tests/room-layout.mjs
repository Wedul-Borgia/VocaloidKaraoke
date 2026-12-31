import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage({
    viewport: { width: 1280, height: 820 },
    deviceScaleFactor: 0.7,
  });
  p.setDefaultTimeout(8000);
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await p.route("**/api/storage",r=>r.fulfill({json:{active:false}}));
  await p.goto("http://127.0.0.1:5173/");
  await click("开始练习");
  for (const mode of ["练歌模式", "学习模式", "编辑模式"]) {
    await click(mode);
    await p
      .locator(
        mode === "编辑模式"
          ? ".cuePanel"
          : mode === "学习模式"
            ? ".wordRow"
            : ".list",
      )
      .first()
      .waitFor();
    for (const [width, height] of [
      [960, 600],
      [1280, 720],
      [1366, 768],
      [1920, 1080],
    ]) {
      await p.setViewportSize({ width, height });
      assert(
        await p.evaluate(
          () =>
            document.documentElement.scrollHeight <= innerHeight &&
            document.documentElement.scrollWidth <= innerWidth &&
            document.querySelector(".transport").getBoundingClientRect()
              .bottom <= innerHeight,
        ),
        mode + " " + width,
      );
    }
  }
  await p.setViewportSize({ width: 1280, height: 820 });
  await click("练歌模式");
  await click("歌曲管理");
  await p.getByLabel("整曲状态").selectOption({ label: "能跟唱" });
  await click("关闭歌曲管理");
  await p.locator(".list button").nth(1).click();
  await p.locator("audio").evaluate((a) => a.pause());
  const widthOfPanel = async () =>
    (await p.locator(".practice > aside").boundingBox()).width;
  const widthBefore = await widthOfPanel();
  const captions = p.locator(".playerCaptions");
  const height = (await captions.boundingBox()).height;
  await click("播放器设置");
  for (const name of ["中文", "假名", "中文", "假名", "中文"]) {
    await click(name);
    assert.equal((await captions.boundingBox()).height, height);
  }
  await click("播放器设置");
  await p.screenshot({ path: ".test-captions.png" });
  assert.equal(await p.getByText("编辑本句", { exact: true }).count(), 0);
  assert.equal(await p.getByText("片段笔记").count(), 0);
  await click("学习模式");
  await p.locator(".wordRow").first().waitFor();
  assert.equal(await p.locator(".studyNavigator .readTool").count(), 2);
  assert.equal(await p.locator(".sentenceActions .readTool").count(), 0);
  assert((await widthOfPanel()) > widthBefore, "学习模式应给精读更多空间");
  assert.equal(await p.getByText("全屏精读").count(), 0);
  await click("编辑模式");
  await p.locator(".cueRow").nth(1).locator('[data-action="编辑"]').click();
  await p.locator(".editingTime dialog.lineForm[open]").waitFor();
  assert.equal(
    await p.locator(".lineForm [name=jp]").inputValue(),
    "夕焼けを追いかけて",
  );
  assert.equal(await p.locator(".lineForm [name=a]").inputValue(), "00:05.000");
  assert.equal(await p.locator(".lineForm [name=b]").inputValue(), "00:10.000");
  assert.equal(await p.locator(".lineForm [name=zh]").inputValue(), "追着晚霞");
  for (const width of [1280, 375]) {
    await p.setViewportSize({ width, height: 760 });
    const form = p.locator(".lineForm");
    await form.evaluate((el) =>
      Promise.all(el.getAnimations().map((a) => a.finished.catch(() => {}))),
    );
    const rect = await form.boundingBox();
    assert(rect.y > 0);
    if (width <= 600) {
      assert(Math.abs(rect.y + rect.height - 760) < 2);
      assert(rect.x === 0 && rect.width === width);
    } else {
      assert(Math.abs(rect.x * 2 + rect.width - width) < 2 && rect.x > 0);
    }
    assert(
      await p
        .locator(".lineForm")
        .evaluate((d) => d.scrollWidth <= d.clientWidth),
    );
  }
  await p.getByLabel("中文译文").fill("测试译文".repeat(20));
  await click("保存本句");
  await p.getByText("已保存", { exact: true }).waitFor();
  await click("学习模式");
  await p.locator(".wordRow").first().waitFor();
  for (const width of [375, 1280]) {
    await p.setViewportSize({ width, height: 760 });
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.screenshot({ path: ".test-header" + width + ".png" });
    assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
    assert(
      await p
        .locator(".studyNavigator")
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
    await p.locator(".current .translation").waitFor();
    const h = (await captions.boundingBox()).height;
    await p.keyboard.press("c");
    assert.equal((await captions.boundingBox()).height, h);
    await p.keyboard.press("c");
    const settings = p.getByRole("button", { name: "播放器设置" });
    const panel = p.locator(".playerOptions");
    assert(await panel.isHidden());
    const before = await settings.boundingBox();
    await settings.click();
    await panel.waitFor();
    const after = await settings.boundingBox();
    assert(
      Math.abs(after.x - before.x) < 1 && Math.abs(after.y - before.y) < 1,
    );
    const box = await panel.boundingBox();
    assert(
      box.x >= 0 &&
        box.x + box.width <= width &&
        box.y >= 0 &&
        box.y + box.height < before.y,
    );
    await p.screenshot({ path: ".test-popover-" + width + ".png" });
    const slider = p.getByLabel("歌词提前毫秒");
    const track = await slider.boundingBox();
    await p.mouse.move(track.x + track.width / 2, track.y + track.height / 2);
    await p.mouse.down();
    await p.mouse.move(
      track.x + track.width * 0.6,
      track.y + track.height / 2,
      { steps: 6 },
    );
    await p.mouse.up();
    assert(await panel.isVisible());
    assert(Number(await slider.inputValue()) > 0);
    await click("重置校准");
    await p.locator(".roomTop h2").click();
    assert(await panel.isHidden());
    await settings.click();
    await p.keyboard.press("Escape");
    assert(await panel.isHidden());
    await settings.click();
    await panel.getByText("快捷键").click();
    assert(await panel.getByText(/全屏播放/).isVisible());
    assert(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth));
    await panel.getByText("快捷键").click();
    await settings.click();
    assert(await panel.isHidden());
    await click("全屏播放");
    await p.locator(".ktvHead").waitFor();
    assert(await p.locator(".siteHeader").isHidden());
    assert(await p.locator(".practice > aside").isHidden());
    const exit = p.getByRole("button", { name: "退出 KTV" });
    assert(
      await exit.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return el.contains(
          document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
        );
      }),
    );
    await p.keyboard.press("Escape");
    await p.locator(".siteHeader").waitFor();
  }
  console.log("PASS 歌曲管理、句子编辑、桌面和手机学习模式全屏播放");
} finally {
  await b.close();
}
