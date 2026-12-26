import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage();
  p.setDefaultTimeout(9000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript(() => {
    if (self !== top) return;
    let handle = "";
    window.mode = "ok";
    window.trackLog = [];
    const dev = navigator.mediaDevices;
    dev.setCaptureHandleConfig = (config) => {
      handle = config.handle;
    };
    dev.getDisplayMedia = async (options) => {
      if (window.mode === "denied")
        throw new DOMException("denied", "NotAllowedError");
      const ctx = (window.ctx ??= new AudioContext());
      await ctx.resume();
      const canvas = document.createElement("canvas");
      const stream = canvas.captureStream(1);
      const v = stream.getVideoTracks()[0];
      v.getSettings = () => ({ displaySurface: "browser" });
      v.getCaptureHandle = () => ({
        handle: window.mode === "wrong" ? "wrong" : handle,
      });
      if (window.mode !== "noaudio") {
        const dest = ctx.createMediaStreamDestination();
        const osc = ctx.createOscillator();
        osc.frequency.value = 440;
        if (window.mode !== "silent") osc.connect(dest);
        osc.start();
        const a = dest.stream.getAudioTracks()[0];
        stream.addTrack(a);
      }
      window.trackLog.push(...stream.getTracks());
      return stream;
    };
  });
  await p.route("https://player.bilibili.com/**", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: `<script>
 let ms=0,paused=true,started=0,rate=1,duration=2600, limit=2600
 function update(){
 if(!paused)ms=Math.min(limit,(performance.now()-started)*rate)
 if(ms>=limit)paused=true
 parent.postMessage({channel:"uta-progress",ms,duration,paused,controls:2,rate,muted:false,blocked:false},"*")
 }
 addEventListener("message",({data:d})=>{
 if(d.channel!=="uta-control")return
 if(d.action==="rate")rate=d.ms
 if(["init","cue","playAt"].includes(d.action))ms=d.ms
 if(d.action==="pause"||d.action==="cue")paused=true
 if(d.action==="playAt"){paused=false;started=performance.now()-ms}
 update()
 })
 setInterval(update,60)
 </script>`,
    }),
  );
  await p.goto(process.env.TEST_URL || "http://127.0.0.1:5173/");
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await click("开始练习");
  await click("编辑模式");
  await click("智能对齐");
  const record = () => click("从当前视频获取音频");
  await record();
  await p.locator(".alignList").waitFor();
  await click("取消");
  await click("我的曲库");
  await click("添加歌曲");
  await p
    .locator("[name=url]")
    .fill("https://www.bilibili.com/video/BV1B7411m7LV");
  await p.locator("[name=name]").fill("当前视频采集测试");
  await click("保存");
  await p.locator(".lyricTool input[type=file]").setInputFiles({
    name: "clip.lrc",
    mimeType: "text/plain",
    buffer: Buffer.from("[00:00]二人\n[00:01]明日\n[00:02.5]"),
  });
  await click("加入当前版本");
  await click("加载并播放 B 站视频");
  await p.getByText(/已同步 B 站进度/).waitFor({ state: "attached" });
  await click("编辑模式");
  await p.locator(".cueList .cueTime").nth(1).click();
  await click("智能对齐");
  const stopped = async () =>
    assert(
      await p.evaluate(() =>
        window.trackLog.every((t) => t.readyState === "ended"),
      ),
    );
  for (const [mode, match] of [
    ["denied", /未获得/],
    ["wrong", /未选中/],
    ["noaudio", /没有收到声音/],
    ["silent", /静音/],
  ]) {
    await p.evaluate((m) => (window.mode = m), mode);
    await record();
    await p.getByRole("alert").filter({ hasText: match }).waitFor();
    await stopped();
  }
  await p.evaluate(() => (window.mode = "ok"));
  await record();
  await p.getByText(/采集中/).waitFor();
  await click("取消采集");
  await p.waitForFunction(() =>
    window.trackLog.every((t) => t.readyState === "ended"),
  );
  await click("智能对齐");
  // Simulate a legacy embed whose last timestamp is 717 ms short.
  await p
    .frames()
    .find((f) => f.url().startsWith("https://player.bilibili.com/"))
    .evaluate(() => {
      duration = 8000;
      limit = 7283;
      update();
    });
  await p.waitForFunction(
    () => document.querySelector('[aria-label="播放进度"]').max === "8000",
  );
  await record();
  await p.getByText(/采集中/).waitFor();
  await p.locator(".alignDialog").screenshot({ path: ".test-video-audio.png" });
  await p.locator(".alignList").waitFor({ timeout: 13000 });
  await stopped();
  await click("取消");
  assert.equal(await p.getByLabel("播放进度").inputValue(), "1000");
  await click("智能对齐");
  await p.getByLabel("标签页采集速度").selectOption("2");
  await record();
  await p.locator(".alignList").waitFor({ timeout: 7500 });
  await stopped();
  await click("取消");
  assert.equal(await p.getByLabel("倍速").inputValue(), "1");
  assert.equal(await p.getByLabel("播放进度").inputValue(), "1000");
  assert.deepEqual(errors, []);
  console.log(
    "PASS demo and simulated Bilibili/tab capture, permission, wrong tab, missing track, silence, abort, restoration and analysis",
  );
} finally {
  await b.close();
}
