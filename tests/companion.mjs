import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { resolve, join } from "node:path";

const directory = process.env.LIVE2D_DIR;
assert(directory, "请设置 LIVE2D_DIR 为已解压的本地模型文件夹");
const url = process.env.TEST_URL || "http://127.0.0.1:5173/";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  page.setDefaultTimeout(25000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const requests = [];
  page.on("request", (req) => requests.push(req));
  // Count WebGL submissions with at least one indexed draw per animation frame.
  await page.addInitScript(() => {
    const state = (window.bench = {
      times: [],
      destroyed: 0,
      textures: 0,
      started: 0,
    });
    let recorded = false;
    const proto = WebGL2RenderingContext.prototype;
    const original = proto.drawElements;
    proto.drawElements = function (...args) {
      if (!recorded && this.canvas.closest?.(".companionStage")) {
        state.times.push(performance.now());
        recorded = true;
        requestAnimationFrame(() => (recorded = false));
      }
      return original.apply(this, args);
    };
    const remove = proto.deleteTexture;
    proto.deleteTexture = function (tex) {
      if (
        this.canvas.matches?.(".companionStage canvas") ||
        this.canvas.hasAttribute?.("data-ready")
      )
        state.textures++;
      return remove.call(this, tex);
    };
    document.addEventListener(
      "webglcontextlost",
      () => state.destroyed++,
      true,
    );
    const reset = () => {
      state.times = [];
      state.started = performance.now();
    };
    document.addEventListener(
      "change",
      (e) => {
        if (e.target.type === "file") reset();
      },
      true,
    );
    document.addEventListener(
      "click",
      (e) => {
        if (e.target.closest(".companionLevels button")) reset();
      },
      true,
    );
  });
  await page.addInitScript(() =>
    localStorage.setItem(
      "uta-note:miku-display",
      JSON.stringify({ hidden: true }),
    ),
  );
  await page.goto(url);
  const menu = page.getByRole("button", { name: "练歌伴侣", exact: true });
  await menu.click();
  assert(!requests.some((r) => r.url().includes("live2dcubismcore")));
  const input = page.locator(".companionControls input");
  const canvas = page.locator(".companionStage canvas");
  const ready = page.locator(".companionStage canvas[data-ready=true]");
  const load = () => input.setInputFiles(resolve(directory));
  const screenshot = async (name) => {
    if (process.env.LIVE2D_SHOTS)
      await page
        .locator(".hero")
        .screenshot({ path: join(process.env.LIVE2D_SHOTS, name + ".png") });
  };
  const initial = requests.length;
  for (const level of ["均衡", "省显存", "高清"]) {
    if (level === "均衡") await load();
    else {
      await menu.click();
      await page.getByRole("button", { name: level, exact: true }).click();
    }
    await page
      .locator(
        ".companionStage canvas[data-ready=true],.companionPanel [role=alert]",
      )
      .waitFor();
    assert(
      await ready.count(),
      await page.locator(".companionPanel [role=alert]").allTextContents(),
    );
    await page.waitForTimeout(700);
    if (level === "均衡") {
      console.log(
        await canvas.evaluate((node) => {
          const gl = node.getContext("webgl2");
          return [
            gl.getParameter(
              gl.getExtension("WEBGL_debug_renderer_info")
                .UNMASKED_RENDERER_WEBGL,
            ),
            node.width,
            node.height,
          ];
        }),
      );
      await menu.click();
      const mark = page.getByRole("checkbox", { name: "显示模型水印" });
      if (await mark.count()) {
        assert.equal(await mark.isChecked(), false);
        await mark.check();
        await mark.uncheck();
      }
      await page.keyboard.press("Escape");
      await page.waitForTimeout(300);
      await screenshot("companion");
      await canvas.click();
      await page.waitForTimeout(500);
      await screenshot("companion-heart");
      await page.waitForTimeout(1600);
    }
    await canvas.hover({ position: { x: 85, y: 140 } });
    const first = await page.evaluate(() => {
      const b = window.bench;
      const first = b.times[0] - b.started;
      b.times = [];
      return first;
    });
    await page.waitForTimeout(6000);
    const result = await page.evaluate(() => {
      const t = window.bench.times;
      const intervals = t
        .slice(1)
        .map((v, i) => v - t[i])
        .sort((a, b) => a - b);
      return {
        frames: t.length,
        fps: Math.round((10000 * (t.length - 1)) / (t.at(-1) - t[0])) / 10,
        p95: Math.round(intervals[Math.floor(intervals.length * 0.95)]),
        over50: intervals.filter((v) => v > 50.5).length,
      };
    });
    assert(result.frames > 1);
    console.log(level, { firstDrawMs: Math.round(first), ...result });
  }
  await page.locator(".hero").evaluate((e) => (e.style.display = "none"));
  await page.waitForTimeout(350);
  const frames = () => page.evaluate(() => window.bench.times.length);
  const paused = await frames();
  await page.waitForTimeout(550);
  assert.equal(await frames(), paused);
  await page.locator(".hero").evaluate((e) => (e.style.display = ""));
  await page.waitForTimeout(550);
  assert((await frames()) > paused);
  await page.getByRole("button", { name: "关闭练歌伴侣" }).click();
  await canvas.waitFor({ state: "detached" });
  const cleaned = await page.evaluate(() => window.bench.textures);
  console.log("WebGL deleteTexture calls", cleaned);
  assert(cleaned >= 18);
  await load();
  await ready.waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await canvas.waitFor({ state: "detached" });
  assert.equal(await menu.count(), 0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await ready.waitFor();
  await page.reload();
  await menu.waitFor();
  assert.equal(await canvas.count(), 0);
  assert(
    !requests
      .slice(initial)
      .some(
        (r) =>
          !r.url().startsWith(new URL(url).origin + "/") ||
          r.method() !== "GET",
      ),
  );
  assert.deepEqual(errors, []);
  console.log(
    "pause, cleanup, reopen, mobile, refresh and local-only checks passed",
  );
} finally {
  await browser.close();
}
