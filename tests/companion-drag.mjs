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
    return el.boundingBox();
  }
  await p.goto(process.env.TEST_URL || "http://127.0.0.1:5173/", {
    timeout: 45000,
  });
  await p.waitForLoadState("networkidle");
  assert.equal(requests.length, 0);
  await p.setViewportSize({ width: 1440, height: 900 });
  await home.waitFor();
  assert.equal(await home.getAttribute("data-watermark"), "true");
  await click("练歌伴侣");
  await p.getByRole("checkbox", { name: "显示模型水印" }).uncheck();
  await p.keyboard.press("Escape");
  await home.evaluate((el) =>
    el.addEventListener(
      "companion-reaction",
      () => (el.dataset.reacted = "true"),
    ),
  );
  const initial = await home.boundingBox();
  const moved = await drag(home, -285, 50);
  assert.ok(
    Math.abs(moved.x - initial.x + 285) < 2 &&
      Math.abs(moved.y - initial.y - 50) < 2,
  );
  assert.equal(await home.getAttribute("data-reacted"), null);
  await home.click();
  assert.equal(await home.getAttribute("data-reacted"), "true");
  assert.equal(await p.locator(".hero").evaluate((el) => el.scrollTop), 0);
  await shot(".hero", "miku-home");
  await p.reload();
  await home.waitFor();
  assert.ok(Math.abs((await home.boundingBox()).x - moved.x) < 2);
  await click("练歌伴侣");
  await click("恢复首页位置");
  await p.keyboard.press("Escape");
  assert.ok(Math.abs((await home.boundingBox()).x - initial.x) < 2);
  await click("关闭练歌伴侣");
  requests.length = 0;
  await p.reload();
  await click("练歌伴侣");
  await btn("显示内置 Miku").waitFor();
  assert.equal(requests.length, 0);
  await btn("显示内置 Miku").click();
  await home.waitFor();
  assert.equal(requests.filter((r) => r.endsWith(".moc3")).length, 1);
  await click("开始练习");
  await stage.waitFor();
  const original = await stage.boundingBox();
  const changed = await drag(stage, -320, -75);
  assert.ok(
    Math.abs(changed.x - original.x + 320) < 2 &&
      Math.abs(changed.y - original.y + 75) < 2,
  );
  assert.ok(await btn("播放").isVisible());
  await shot(".screen", "miku-stage");
  await stage.click();
  await btn("暂停").waitFor();
  await click("暂停");
  await click("学习模式");
  await stage.waitFor({ state: "detached" });
  await click("练歌模式");
  await stage.waitFor();
  assert.ok(Math.abs((await stage.boundingBox()).x - changed.x) < 2);
  await click("播放器设置");
  await click("复位");
  assert.ok(Math.abs((await stage.boundingBox()).x - original.x) < 2);
  assert.deepEqual(errors, []);
  console.log(
    "PASS narrow, builtin, click/drag, persisted position, reset, hide/show and playback",
  );
} finally {
  await b.close();
}
