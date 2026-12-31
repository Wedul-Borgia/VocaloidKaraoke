import { chromium } from "playwright-core";
import { zipSync } from "fflate";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";

const browser = await chromium.launch({ channel: "chrome", args: [
  "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream",
] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(8000);
  const requests = [];
  page.on("request", r => requests.push(r.url()));
  await page.route("**/live2d/live2dcubismcore.min.js", route => route.fulfill({status:404}));
  await page.goto(process.env.TEST_URL || "http://127.0.0.1:5173/");
  await page.getByRole("button", {name:"练歌伴侣", exact:true}).first().click();
  const panel = page.locator(".liveImport");
  await panel.waitFor();
  assert.equal(await panel.locator("a").count(), 4);
  const zip = zipSync({"SDK/Core/live2dcubismcore.min.js": new TextEncoder().encode("window.untrusted = true")});
  const dataTransfer = await page.evaluateHandle(bytes => {
    const items = new DataTransfer();
    items.items.add(new File([new Uint8Array(bytes)], "sdk.zip"));
    return items;
  }, Array.from(zip));
  await panel.getByText("拖入文件", {exact:false}).dispatchEvent("drop", { dataTransfer });
  await panel.getByText(/Core 校验失败/).waitFor();
  assert.equal(await page.evaluate(() => window.untrusted), undefined);
  assert.ok(!requests.some(url => url.includes("/companions/miku/")));
  await panel.locator("input").setInputFiles({name:"empty.zip", mimeType:"application/zip", buffer:Buffer.from(zipSync({}))});
  await panel.getByText(/没有找到/).waitFor();
  const url = "https://cubism.live2d.com/sdk-web/core/05/live2dcubismcore.min.js";
  assert.ok(!requests.includes(url));
  await page.route(url, route => route.fulfill({body:"window.untrusted = true", headers:{"Access-Control-Allow-Origin":"*"}}));
  await panel.getByRole("button", {name:/一键安装/}).click();
  await panel.getByText(/Core 校验失败/).waitFor();
  assert.equal(requests.filter(r => r === url).length, 1);
  assert.equal(await page.evaluate(() => window.untrusted), undefined);
  const fixture = "public/live2d/live2dcubismcore.min.js";
  if (existsSync(fixture)) {
    await page.route(url, route => route.fulfill({path:fixture, headers:{"Access-Control-Allow-Origin":"*"}}));
    await panel.getByRole("button", {name:/一键安装/}).click();
    await panel.getByText(/已就绪/).waitFor();
    await page.reload();
    await page.getByRole("button", {name:"练歌伴侣", exact:true}).first().click();
    await panel.getByText(/已就绪/).waitFor();
    assert.equal(requests.filter(r => r === url).length, 2);
    if (process.env.LIVE2D_RAR) {
      await panel.locator("input").setInputFiles(process.env.LIVE2D_RAR);
      await page.locator(".companionStage canvas[data-ready=true]").waitFor({timeout:30000})
        .catch(async error => { console.error(await panel.innerText()); throw error; });
      const canvas = page.locator(".companionStage canvas[data-ready=true]");
      assert.equal(await canvas.getAttribute("data-watermark"), "false");
      for (const [width, height] of [[1440, 900], [1280, 720], [1920, 1080]]) {
        await page.setViewportSize({width, height});
        const box = await canvas.boundingBox();
        assert.ok(Math.abs(box.height - height / 2) < 1);
      }
      console.log("RAR model loaded, watermark off, half-height verified");
      const button = name => page.getByRole("button", {name, exact:true}).first();
      const open = async () => {
        if (!await panel.isVisible()) await button("练歌伴侣").click();
        await panel.waitFor();
      };
      await open();
      await page.locator(".partnerActions summary").click();
      await button("开启麦克风口型").click();
      await button("关闭麦克风口型").waitFor();
      assert.notEqual(await canvas.getAttribute("data-voice"), null);
      await page.keyboard.press("Escape");
      await button("麦克风开启 · 停止").click();
      await open();
      await page.locator(".partnerActions summary").click();
      await button("开启麦克风口型").waitFor();
      assert.equal(await canvas.getAttribute("data-voice"), null);
      const preview = page.locator(".partnerActions button").filter({hasText:/预览 ·/}).first();
      if (await preview.count()) {
        await preview.click();
        await page.waitForSelector('canvas[data-motion="0"]');
        await button("停止动作").click();
        await page.locator(".partnerActions select").first().selectOption("motion:0");
        await page.keyboard.press("Escape");
        await canvas.dispatchEvent("click");
        await page.waitForSelector('canvas[data-motion="0"]');
        await open();
        console.log("Motion playback and mapping passed");
      }
      console.log("Simulated microphone passed");
      await button("记住此模型").click();
      await page.getByText("已记住此模型").waitFor();
      await button("重命名").click();
      await page.getByLabel("模型名称").fill("A");
      await button("保存").click();
      await page.getByText("使用中 · A").waitFor();
      await page.keyboard.press("Escape");
      await canvas.dispatchEvent("wheel", {deltaY:-100});
      await open();
      const scale = page.getByRole("slider", {name:"模型高度"});
      assert.equal(await scale.inputValue(), "55");
      await panel.locator("input").setInputFiles(process.env.LIVE2D_RAR);
      await button("记住此模型").click();
      await page.getByText("我的模型 · 2").waitFor();
      assert.equal(await scale.inputValue(), "50");
      await button("显示 A").click();
      await page.waitForFunction(() => JSON.parse(localStorage.getItem("uta-note:companion-display")).preferences.height === 55);
      await page.reload();
      await canvas.waitFor();
      await open();
      assert.equal(await scale.inputValue(), "55");
      await button("清除记忆 A").click();
      await button("确认清除").click();
      await page.getByText("我的模型 · 1").waitFor();
      await page.reload();
      await canvas.waitFor();
      await open();
      assert.equal(await scale.inputValue(), "50");
      console.log("Model library and independent zoom passed");
      // Recreate the v1.40 layout in this isolated test profile only.
      await page.evaluate(async () => {
        const db = await new Promise(resolve => {
          const req = indexedDB.open("uta-note-companion", 1);
          req.onsuccess = () => resolve(req.result);
        });
        await new Promise((resolve, reject) => {
          const tx = db.transaction("companion", "readwrite");
          tx.oncomplete = resolve;
          tx.onabort = reject;
          const store = tx.objectStore("companion");
          const req = store.getAll(IDBKeyRange.bound("model:", "model;"));
          req.onsuccess = () => {
            if (req.result.length !== 1) return tx.abort();
            store.clear();
            store.put(req.result[0], "model");
            store.put({id:"legacy", preferences:{}}, "info");
          };
        });
        db.close();
        localStorage.setItem("uta-note:companion-display", JSON.stringify({
          id:"legacy", preferences:{marked:true, limit:2048}
        }));
      });
      await page.reload();
      await canvas.waitFor();
      await open();
      await page.getByText("我的模型 · 1").waitFor();
      assert.equal(await scale.inputValue(), "50");
      assert.equal(await canvas.getAttribute("data-watermark"), "true");
      console.log("Legacy migration passed");
      await page.keyboard.press("Escape");
      const actor = await canvas.elementHandle();
      await page.getByRole("button",{name:/^(开始|继续)练习$/}).first().click();
      await page.locator(".stagePartner .stageDrag").waitFor();
      await button("全屏播放").click();
      await button("歌词设置").click();
      await button("全屏显示伴侣").click();
      await button("完成").click();
      await page.locator(".ktv .stagePartner canvas[data-ready=true]").waitFor();
      assert.ok(await actor.evaluate(el => document.fullscreenElement?.contains(el) && !el.closest("[inert]")));
      await button("退出全屏").click();
      await page.locator(".stage.ktv").waitFor({state:"detached"});
      assert.ok(await actor.evaluate(el => el.isConnected && !el.closest(".stage")));
      console.log("Fullscreen companion canvas preserved");
    }
  }
  console.log("Live2D import checks passed");
} finally {
  await browser.close();
}
