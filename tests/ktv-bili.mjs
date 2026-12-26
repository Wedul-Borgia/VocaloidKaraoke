import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage();
  p.setDefaultTimeout(8000);
  let loads = 0;
  await p.route("https://player.bilibili.com/**", (route) => {
    loads++;
    return route.fulfill({
      contentType: "text/html",
      body: `<script>
 let ms=0,paused=true
 addEventListener("message",({data})=>{
 if(data.channel!=="uta-control")return
 if(["cue","playAt","init"].includes(data.action))ms=data.ms
 if(["play","playAt"].includes(data.action))paused=false
 if(["cue","pause"].includes(data.action))paused=true
 parent.postMessage({channel:"uta-progress",ms,duration:60000,paused,controls:2,rate:1,blocked:false,muted:false},"*")
 })
 </script>`,
    });
  });
  await p.goto(process.env.TEST_URL || "http://127.0.0.1:5173/");
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  await click("我的曲库");
  await click("添加歌曲");
  await p
    .locator("[name=url]")
    .fill("https://www.bilibili.com/video/BV1B7411m7LV");
  await p.locator("[name=name]").fill("双行切换测试");
  await click("保存");
  await p.locator(".lyricTool input[type=file]").setInputFiles({
    name: "test.lrc",
    mimeType: "text/plain",
    buffer: Buffer.from("[00:03]二人きり\n[00:08]明日\n[00:12]"),
  });
  await click("加入当前版本");
  await click("加载并播放 B 站视频");
  assert(await p.locator(".playerOptions").isHidden());
  assert(await p.getByText(/已同步 B 站进度/).isHidden());
  await p.getByText(/已同步 B 站进度/).waitFor({ state: "attached" });
  await p.getByRole("button", { name: "播放器设置" }).click();
  await p.locator(".keyGuide summary").click();
  await p.locator(".keyGuide kbd").first().waitFor();
  await p.getByText(/已同步 B 站进度/).waitFor();
  await p.screenshot({ path: ".test-options.png" });
  await click("提前 100 ms");
  assert.equal(await p.getByLabel("歌词提前毫秒").inputValue(), "100");
  assert.equal(await p.getByLabel("播放进度").inputValue(), "0");
  await p
    .locator(".dualCaptions .ktvRest")
    .filter({ hasText: "3 秒后起唱" })
    .waitFor();
  assert(
    await p
      .locator(".dualCaptions .ktvRest")
      .evaluate(
        (el) =>
          parseFloat(getComputedStyle(el).fontSize) >=
          0.9 *
            parseFloat(getComputedStyle(el.closest(".dualCaptions")).fontSize),
      ),
  );
  await p.locator(".nextCaption").filter({ hasText: "二人" }).waitFor();
  await click("全屏播放");
  await p.locator(".ktvRest").filter({ hasText: "3 秒后起唱" }).waitFor();
  await click("下一句");
  await p.locator(".singing rt").filter({ hasText: "ふたり" }).waitFor();
  await p.keyboard.press("Space");
  await click("点击画面暂停");
  await p.getByRole("button", { name: "播放", exact: true }).waitFor();
  await p.keyboard.press("r");
  await p.locator(".ktv button.active").filter({ hasText: "循环" }).waitFor();
  await click("下一句");
  await p.locator(".ktvSlot:nth-child(2).singing").waitFor();
  assert.equal(await p.locator(".upcoming").count(), 0);
  await click("退出 KTV");
  await p.getByText(/已同步 B 站进度/).waitFor({ state: "attached" });
  await p.locator(".list button").nth(1).click();
  await p.waitForFunction(
    () => document.querySelector('[aria-label="播放进度"]').value === "7900",
  );
  await p.locator(".lyrics").filter({ hasText: "明日" }).waitFor();
  await click("学习模式");
  await click("精读 明日");
  const preview = p.locator(".readDetail");
  await preview.getByText(/00:07.900 – 00:11.900/).waitFor();
  await click("播放器设置");
  await click("延后 100 ms");
  await click("延后 100 ms");
  await preview.getByText(/00:08.100 – 00:12.100/).waitFor();
  await click("播放器设置");
  await click("听片段");
  const progress = p.getByLabel("播放进度");
  await p.waitForFunction(
    () => document.querySelector('[aria-label="播放进度"]').value === "8100",
  );
  await p
    .frameLocator("iframe")
    .locator("body")
    .evaluate(() =>
      parent.postMessage(
        {
          channel: "uta-progress",
          ms: 12120,
          duration: 60000,
          paused: false,
          controls: 2,
          rate: 1,
          blocked: false,
          muted: false,
        },
        "*",
      ),
    );
  await p.getByRole("button", { name: "播放", exact: true }).waitFor();
  assert.equal(await progress.inputValue(), "8100");
  await click("播放器设置");
  await click("提前 100 ms");
  await click("提前 100 ms");
  await click("播放器设置");
  await click("听片段");
  await p.waitForFunction(
    () => document.querySelector('[aria-label="播放进度"]').value === "7900",
  );
  await click("暂停");
  await click("编辑范围");
  await click("起点提前 50 ms");
  await click("保存范围");
  await preview.getByRole("alert").waitFor();
  await click("取消");
  await click("编辑范围");
  await click("起点延后 50 ms");
  await p.getByLabel("试听终点").fill("00:11.800");
  await click("试听新范围");
  await p.waitForFunction(
    () => document.querySelector('[aria-label="播放进度"]').value === "7950",
  );
  await click("保存范围");
  await preview.getByText(/00:07.950 – 00:11.800/).waitFor();
  await click("关闭词卡");
  await click("练歌模式");
  assert.equal(await p.getByLabel("歌词提前毫秒").inputValue(), "100");
  await click("播放器设置");
  await click("重置校准");
  await p.locator(".lyrics").filter({ hasText: "二人" }).waitFor();
  await click("编辑模式");
  await p.locator(".cueList .cueTime").first().click();
  await click("试听本句");
  await p.getByRole("button", { name: "暂停", exact: true }).waitFor();
  await p
    .frameLocator("iframe")
    .locator("body")
    .evaluate(() =>
      parent.postMessage(
        {
          channel: "uta-progress",
          ms: 8020,
          duration: 60000,
          paused: false,
          controls: 2,
          rate: 1,
          blocked: false,
          muted: false,
        },
        "*",
      ),
    );
  await p.getByRole("button", { name: "播放", exact: true }).waitFor();
  const frame = p.frameLocator("iframe").locator("body");
  await frame.evaluate(() =>
    parent.postMessage(
      {
        channel: "uta-progress",
        ms: 1200,
        duration: 60000,
        paused: true,
        controls: 2,
        rate: 1,
      },
      "*",
    ),
  );
  await p.locator('.timeline small[title="00:01.200"]').waitFor();
  assert.equal(await p.locator(".timeline small").first().innerText(), "00:02");
  assert.equal(await p.getByLabel("播放进度").inputValue(), "1200");

  await click("练歌模式");
  await p.locator(".list button").first().click();
  await click("还会卡");
  await p.locator(".list button").nth(1).click();
  await click("还会卡");
  await click("困难句连练");
  await p.waitForFunction(
    () => document.querySelector('[aria-label="播放进度"]').value === "3000",
  );
  const reportProgress = (ms) =>
    frame.evaluate(
      (_, ms) =>
        parent.postMessage(
          {
            channel: "uta-progress",
            ms,
            duration: 60000,
            paused: false,
            controls: 2,
            rate: 1,
          },
          "*",
        ),
      ms,
    );
  await reportProgress(8020);
  await p.getByText(/结束连练 · 2/).waitFor();
  await reportProgress(12010);
  await p.getByText("本轮完成 · 2 句").waitFor();
  await p.getByRole("button", { name: "播放", exact: true }).waitFor();
  assert.equal(await p.getByLabel("播放进度").inputValue(), "8000");
  assert.equal(loads, 1);
  assert.equal(await p.locator("iframe").count(), 1);
  console.log(
    "PASS simulated Bilibili progress, intro, guard, loop, next line and no iframe reload",
  );
} finally {
  await browser.close();
}
