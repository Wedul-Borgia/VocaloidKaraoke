import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { readFile } from "node:fs/promises";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({
    viewport: { width: 1366, height: 768 },
    reducedMotion: "reduce",
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(11000);
  // The test page has no route to a hardware microphone.
  await p.addInitScript(() => {
    window.requests = 0;
    window.streams = [];
    window.signalMode = "test";
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: async () => {
        window.requests++;
        if (window.signalMode === "deny")
          throw new DOMException("denied", "NotAllowedError");
        if (window.signalMode === "wait")
          await new Promise((resolve) => (window.resolveMic = resolve));
        const ctx = new AudioContext();
        await ctx.resume();
        const source = ctx.createOscillator(),
          amp = ctx.createGain(),
          out = ctx.createMediaStreamDestination();
        amp.gain.value = 0.16;
        const modulator = ctx.createOscillator(),
          modulation = ctx.createGain();
        modulator.frequency.value = 2.2;
        modulation.gain.value = 0.14;
        modulator.connect(modulation).connect(amp.gain);
        modulator.start();
        source.connect(amp).connect(out);
        source.start();
        window.streams.push(out.stream);
        window.signalContext = ctx;
        return out.stream;
      },
    });
  });
  const btn = (name) => p.getByRole("button", { name, exact: true }).first();
  const click = (name) => btn(name).click();
  const ui = p.locator(".recordStudio");
  const shot = (name) =>
    p.screenshot({
      path: ".test-v128-" + name + ".png",
      animations: "disabled",
    });
  const released = () =>
    p.waitForFunction(() =>
      window.streams.every((s) =>
        s.getTracks().every((t) => t.readyState === "ended"),
      ),
    );
  await p.goto("http://127.0.0.1:5173/", { timeout: 45000 });
  await click("开始练习");
  await btn("播放").waitFor();
  await click("录音对照");
  await ui.waitFor();
  await btn("开始录音").waitFor();
  await p.locator(".takeWave path").first().waitFor();
  assert.equal(await p.evaluate(() => window.requests), 0);
  await p.getByLabel("录音范围").selectOption("片段");
  await p.getByLabel("录音结束句").selectOption("1");
  assert.match(await ui.innerText(), /00:00 – 00:10/);
  await p.getByLabel("录音范围").selectOption("整曲");
  assert.match(await ui.innerText(), /00:00 – 00:15/);
  await p.getByLabel("录音范围").selectOption("单句");
  await p.getByLabel("录音起始句").selectOption("1");
  await p.evaluate(() => (window.signalMode = "deny"));
  await click("开始录音");
  await ui.getByText(/未获得麦克风权限/).waitFor();
  await p.evaluate(() => (window.signalMode = "wait"));
  await click("开始录音");
  await click("取消录音");
  await p.evaluate(() => {
    window.signalMode = "test";
    window.resolveMic();
  });
  await p.waitForFunction(() => window.streams.length > 0);
  await released();
  await click("开始录音");
  await ui.getByText(/秒后开唱/).waitFor();
  await click("取消录音");
  await released();
  await click("开始录音");
  await btn("停止录音").waitFor();
  await p.waitForFunction(
    () => document.querySelector(".recordStudio meter")?.value > 0,
  );
  await ui.getByText("尚未保存").waitFor();
  await released();
  assert.equal(await p.locator(".takeWave path").count(), 2);
  await click("播放录音");
  await p.waitForFunction(
    () => Number(document.querySelector('[aria-label="录音定位"]').value) > 280,
  );
  await click("播放原唱");
  await btn("暂停原唱").waitFor();
  assert(Number(await p.getByLabel("原唱定位").inputValue()) > 200);
  await click("暂停原唱");
  await click("节奏");
  await p.getByLabel("录音定位").press("End");
  await p.getByLabel("录音定位").press("Home");
  await click("发音");
  await click("保存录音");
  await ui.getByText("已保存到本机").waitFor();
  await ui.evaluate((d) => (d.scrollTop = 0));
  await shot("studio");
  const download = p.waitForEvent("download");
  await click("导出 WAV");
  const wav = await readFile(await (await download).path());
  assert.equal(wav.toString("ascii", 0, 4), "RIFF");
  assert.equal(wav.length, 44 + wav.readUInt32LE(24) * 10);
  assert(wav.subarray(44, 2048).some((n) => n !== 0));
  await ui.locator("input[type=file]").setInputFiles({
    name: "microphone.wav",
    mimeType: "audio/wav",
    buffer: wav,
  });
  await ui.getByText("microphone.wav").waitFor();
  await click("重新录制");
  await ui.getByText(/参考音频不足/).waitFor();
  await click("移除本地原唱");
  await p.keyboard.press("Escape");
  await ui.waitFor({ state: "detached" });
  await p.reload();
  await click("继续练习");
  await btn("播放").waitFor();
  await click("录音对照");
  await ui.getByText(/历史录音 · 1/).waitFor({ state: "attached" });
  await p.getByLabel("历史录音").selectOption({ index: 1 });
  await btn("移除发音标记").waitFor();
  await btn("移除节奏标记").waitFor();
  await click("播放录音");
  await btn("暂停录音").waitFor();
  await click("暂停录音");
  await click("重新录制");
  await btn("停止录音").waitFor();
  await p.waitForTimeout(680);
  await click("停止录音");
  await ui.getByText("尚未保存").waitFor();
  await released();
  await p.keyboard.press("Escape");
  await p.getByRole("alertdialog").waitFor();
  await p.keyboard.press("Escape");
  await click("保存录音");
  await ui.getByText("已保存到本机").waitFor();
  assert.equal(await p.getByLabel("历史录音").locator("option").count(), 3);
  await p.getByLabel("历史录音").selectOption({ index: 2 });
  await btn("移除节奏标记").waitFor();
  for (const [width, height] of [
    [390, 844],
    [320, 640],
    [844, 390],
    [1366, 768],
  ]) {
    await p.setViewportSize({ width, height });
    await p.waitForTimeout(190);
    assert(
      await ui.evaluate(
        (d) =>
          d.scrollWidth <= d.clientWidth + 1 &&
          document.body.scrollWidth <= innerWidth,
      ),
      width + "px overflow",
    );
    if (width === 390) await shot("mobile");
  }
  await click("移除发音标记");
  await click("保存标记");
  await click("删除");
  await click("确认删除");
  await btn("开始录音").waitFor();
  await p.keyboard.press("Escape");
  await ui.waitFor({ state: "detached" });
  await click("练习手帐");
  const backup = p.waitForEvent("download");
  await click("导出备份");
  const json = await readFile(await (await backup).path(), "utf8");
  assert(!json.includes("audio/wav"));
  assert.equal(JSON.parse(json).songs[0].versions[0].pos, 0);
  for (const width of [320, 390, 768, 1024]) {
    await p.setViewportSize({ width, height: 820 });
    await click("首页");
    await click("继续练习");
    await btn("录音对照").waitFor();
    assert(
      await p
        .locator(".roomTop")
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      width + " entry",
    );
    if (width === 390) await shot("entry");
  }
  await p.setViewportSize({ width: 1366, height: 768 });
  await p.route("https://player.bilibili.com/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<script>
let ms=0,paused=true,frozen=false;
function send(){parent.postMessage({channel:"uta-progress",ms,duration:60000,paused,controls:2,rate:1,blocked:false,muted:false},"*")}
addEventListener("message",({data})=>{
if(data.channel!=="uta-control")return;
if(["cue","playAt","init"].includes(data.action))ms=data.ms;
if(["play","playAt"].includes(data.action))paused=false;
if(["cue","pause"].includes(data.action))paused=true;
send()
});
setInterval(()=>{if(!paused&&!frozen){ms+=50;send()}},50)
</script>`,
    }),
  );
  await click("我的曲库");
  await click("添加歌曲");
  await p
    .locator("[name=url]")
    .fill("https://www.bilibili.com/video/BV1B7411m7LV");
  await p.locator("[name=name]").fill("模拟录音");
  await click("保存");
  await p.locator(".lyricTool input[type=file]").setInputFiles({
    name: "test.lrc",
    mimeType: "text/plain",
    buffer: Buffer.from("[00:03]练习句一\n[00:09]练习句二\n[00:15]"),
  });
  await click("加入当前版本");
  await click("加载并播放 B 站视频");
  await p.getByText(/已同步 B 站进度/).waitFor({ state: "attached" });
  await click("录音对照");
  await click("开始录音");
  await btn("停止录音").waitFor();
  // Both the live chart and the waveform view show the take clock.
  await p.waitForFunction(() => {
    const clock = document.querySelector(".recordStudio .studioBar strong");
    const seconds = clock?.textContent.match(/^(\d+):(\d+(?:\.\d+)?)/);
    return seconds && Number(seconds[1]) * 60 + Number(seconds[2]) > 0.35;
  });
  await p
    .frameLocator("iframe")
    .locator("body")
    .evaluate(() => {
      frozen = true;
    });
  await ui.getByText(/视频缓冲或跳转/).waitFor();
  await released();
  await click("保存录音");
  await ui.getByText("已保存到本机").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "PASS synthetic mic, cancellation, WAV, ranges, A/B, notes, date history, mobile, deletion and independent library",
  );
} finally {
  await browser.close();
}
