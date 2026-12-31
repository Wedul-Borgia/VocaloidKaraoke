import { chromium } from "playwright-core";
import { join } from "node:path";
import assert from "node:assert/strict";
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage({ viewport: { width: 390, height: 830 } });
  const requests = [],
    errors = [];
  p.on("pageerror", (e) => errors.push(e.message)).on("request", (r) => {
    if (/companions\/miku|live2dcubismcore/.test(r.url()))
      requests.push(r.url());
  });
  const btn = (name) => p.getByRole("button", { name, exact: true }).first(),
    click = (name) => btn(name).click();
  const home = p.locator(".companionStage canvas[data-ready=true]"),
    stage = p.locator(".stagePartner .stageDrag");
  const shot = async (selector, file) => {
    if (process.env.LIVE2D_SHOTS)
      await p
        .locator(selector)
        .screenshot({ path: join(process.env.LIVE2D_SHOTS, file + ".png") });
  };
  async function drag(el, dx, dy) {
    const { x, y, width, height } = await el.boundingBox();
    const cx = x + width / 2,
      cy = y + height / 2;
    await p.mouse.move(cx, cy);
    await p.mouse.down();
    await p.mouse.move(cx + dx, cy + dy, { steps: 8 });
    await p.mouse.up();
    return actor.boundingBox();
  }
  await p.goto(process.env.TEST_URL || "http://127.0.0.1:5173/", {
    timeout: 45000,
  });
  await p.waitForLoadState("networkidle");
  assert.equal(requests.length, 0);
  await p.setViewportSize({ width: 1440, height: 900 });
  assert.ok(process.env.LIVE2D_DIR, "请设置 LIVE2D_DIR");
  await click("练歌伴侣");
  await p.getByLabel("选择 Live2D 文件夹").setInputFiles(process.env.LIVE2D_DIR);
  await home.waitFor();
  assert.equal(await home.getAttribute("data-watermark"), "false");
  await click("练歌伴侣");
  await click("记住此模型");
  await p.getByText("已记住此模型").waitFor();
  await p.getByRole("checkbox", { name: "显示模型水印" }).uncheck();
  await p.keyboard.press("Escape");
  await home.evaluate((el) =>
    el.addEventListener(
      "companion-reaction",
      () => (el.dataset.reacted = "true"),
    ),
  );
  const actor = p.locator(".floatingPartner");
  async function trackRenderer() {
    await home.evaluate((canvas) => {
      const gl = canvas.getContext("webgl2");
      const stats = (window.liveRenderer = {
        canvas,
        gl,
        uploads: 0,
        draws: 0,
      });
      const upload = gl.texImage2D,
        draw = gl.drawElements;
      gl.texImage2D = function (...args) {
        if (args.some((x) => x instanceof ImageBitmap)) stats.uploads++;
        return upload.apply(this, args);
      };
      gl.drawElements = function (...args) {
        stats.draws++;
        return draw.apply(this, args);
      };
    });
  }
  async function checkRenderer() {
    const state = await p.evaluate(() => {
      const layer = document.querySelector(".floatingPartner");
      const { canvas, gl, uploads } = window.liveRenderer;
      return [
        layer?.parentElement ===
          document.querySelector(".siteHeader")?.parentElement,
        layer?.querySelector("canvas") === canvas,
        canvas.getContext("webgl2") === gl && !gl.isContextLost(),
        canvas.dataset.ready,
        uploads,
      ];
    });
    assert.deepEqual(state, [true, true, true, "true", 0]);
  }
  async function checkHidden() {
    await actor.waitFor({ state: "hidden" });
    await checkRenderer();
    await p.waitForTimeout(120);
    const frames = await p.evaluate(() => window.liveRenderer.draws);
    await p.waitForTimeout(140);
    assert.equal(await p.evaluate(() => window.liveRenderer.draws), frames);
  }
  await trackRenderer();
  async function checkPosition(expected) {
    if (await p.evaluate(() => !!window.liveRenderer)) await checkRenderer();
    const rect = await actor.boundingBox();
    for (const field of ["x", "y", "width", "height"])
      assert.ok(
        Math.abs(rect[field] - expected[field]) < 1,
        field + " " + rect[field] + " vs " + expected[field],
      );
  }
  const initial = await actor.boundingBox();
  assert.ok(
    initial.height > initial.width &&
      1440 - initial.x - initial.width < 24 &&
      900 - initial.y - initial.height < 24,
  );
  const moved = await drag(home, -410, -380);
  assert.ok(
    Math.abs(moved.x - initial.x + 410) < 2 &&
      Math.abs(moved.y - initial.y + 380) < 2,
  );
  assert.equal(await home.getAttribute("data-reacted"), null);
  await home.click();
  assert.equal(await home.getAttribute("data-reacted"), "true");
  assert.equal(await p.locator(".hero").evaluate((el) => el.scrollTop), 0);
  await shot(".companionStage", "miku-home");
  for (const name of ["我的曲库", "练习手帐", "生词本", "首页"]) {
    await click(name);
    await home.waitFor();
    assert.equal(await actor.count(), 1);
    await checkPosition(moved);
  }
  await click(/^(开始|继续)练习$/);
  await stage.waitFor();
  await checkPosition(moved);
  await click("首页");
  await home.waitFor();
  await checkPosition(moved);
  await p.reload();
  await home.waitFor();
  await checkPosition(moved);
  await drag(home, 1230, -690);
  const edge = await actor.boundingBox();
  assert.ok(Math.abs(edge.x + edge.width - 1440) < 1 && Math.abs(edge.y) < 1);
  await p.setViewportSize({ width: 1024, height: 680 });
  const small = await actor.boundingBox();
  assert.ok(
    Math.abs(small.x + small.width - 1024) < 1 && Math.abs(small.y) < 1,
  );
  await p.setViewportSize({ width: 1440, height: 900 });
  await checkPosition(edge);
  await drag(home, -320, 300);
  await click("练歌伴侣");
  await click("恢复默认位置");
  await p.keyboard.press("Escape");
  await checkPosition(initial);
  await click("关闭练歌伴侣");
  requests.length = 0;
  await p.reload();
  await click("练歌伴侣");
  await p.locator(".companionSaved button").first().click();
  await home.waitFor();
  await trackRenderer();
  assert.equal(requests.filter((r) => r.endsWith(".moc3")).length, 0);
  await click(/^(开始|继续)练习$/);
  await stage.waitFor();
  await checkPosition(initial);
  const original = await actor.boundingBox();
  await click("录音对照");
  await p.locator(".recordStudio").waitFor();
  await checkHidden();
  await p.keyboard.press("Escape");
  await stage.waitFor();
  await checkPosition(original);
  const changed = await drag(stage, -490, -300);
  assert.ok(
    Math.abs(changed.x - original.x + 490) < 2 &&
      Math.abs(changed.y - original.y + 300) < 2,
  );
  assert.ok(await btn("播放").isVisible());
  await shot(".stagePartner", "miku-stage");
  await stage.click();
  await btn("暂停").waitFor();
  await click("暂停");
  await click("学习模式");
  await stage.waitFor({ state: "detached" });
  await home.waitFor();
  await checkPosition(changed);
  await click("编辑模式");
  await checkHidden();
  await click("练歌模式");
  await stage.waitFor();
  await checkPosition(changed);
  await click("首页");
  await home.waitFor();
  await checkPosition(changed);
  await click(/^(开始|继续)练习$/);
  await stage.waitFor();
  await checkPosition(changed);
  await click("播放器设置");
  await click("隐藏");
  await stage.waitFor({ state: "detached" });
  await checkHidden();
  await click("显示");
  await stage.waitFor();
  await checkPosition(changed);
  await click("复位");
  await checkPosition(original);
  await p.keyboard.press("Escape");
  await click("首页");
  await home.waitFor();
  await checkPosition(initial);
  assert.equal(requests.filter((r) => r.endsWith(".moc3")).length, 0);
  await p.evaluate(() => {
    const key = "uta-note:companion-display";
    const display = JSON.parse(localStorage.getItem(key));
    display.preferences = { homePosition: { x: 0.62, y: 0.2 },
      stagePosition: { x: 0.1, y: 0.3 }, marked: false };
    localStorage.setItem(key, JSON.stringify(display));
  });
  await p.reload();
  await home.waitFor();
  await checkPosition({
    ...initial,
    x: (1440 - initial.width) * 0.62,
    y: (900 - initial.height) * 0.2,
  });
  await click("练歌伴侣");
  await click("恢复默认位置");
  await p.reload();
  await home.waitFor();
  await checkPosition(initial);
  assert.deepEqual(errors, []);
  console.log(
    "PASS persistent WebGL canvas, hidden rendering pause, shared viewport drag, resize, reload, legacy migration, reset, hide/show, mobile and playback",
  );
} finally {
  await b.close();
}
