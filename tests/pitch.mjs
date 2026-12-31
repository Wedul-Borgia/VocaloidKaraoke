import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { join } from "node:path";
import { voiceWav } from "../src/domain/recording.ts";
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage({ viewport: { width: 1366, height: 820 } });
  const errors = [],
    uploads = [];
  p.on("pageerror", (e) => errors.push(e.message)).on("request", (r) => {
    if (r.method() === "POST" && r.url().includes("/api/") && !(new URL(r.url()).pathname === "/api/storage" && r.postData() === '{"op":"status"}'))
      uploads.push(r.url());
  });
  p.setDefaultTimeout(18000);
  // Isolated test oscillator, never a system microphone.
  await p.addInitScript(() => {
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: async () => {
        const ctx = new AudioContext();
        await ctx.resume();
        const source = ctx.createOscillator(),
          amp = ctx.createGain(),
          stream = ctx.createMediaStreamDestination();
        amp.gain.value = 0.18;
        source.frequency.value = 440;
        const wobble = ctx.createOscillator(),
          depth = ctx.createGain();
        depth.gain.value = 3;
        wobble.frequency.value = 3;
        wobble.connect(depth).connect(source.frequency);
        source.connect(amp).connect(stream);
        source.start();
        wobble.start();
        return stream.stream;
      },
    });
  });
  const btn = (name) => p.getByRole("button", { name, exact: true }).first();
  const click = (name) => btn(name).click();
  const panel = p.locator(".pitchPanel");
  const shot = async (name) => {
    if (process.env.PITCH_SHOTS)
      await panel.screenshot({
        path: join(process.env.PITCH_SHOTS, name + ".png"),
      });
  };
  await p.goto(process.env.TEST_URL || "http://127.0.0.1:5173/", {
    timeout: 60000,
  });
  await click("开始练习");
  await click("录音对照");
  await p.getByLabel("录音起始句").selectOption("1");
  await p.getByRole("checkbox", { name: "跟随原唱录制" }).uncheck();
  await click("开始录音");
  await p.locator(".recordStudio").getByText("尚未保存").waitFor();
  await click("音高分析");
  const summary = panel.locator(".pitchSummary");
  await summary.waitFor();
  assert.equal(await panel.locator(".vocalProfile button").count(), 3);
  assert.match(await panel.locator(".vocalProfile").innerText(), /A4/);
  console.log(await summary.innerText());
  assert.match(await summary.innerText(), /43\d–44\d Hz/);
  assert.equal(await panel.locator(".pitchReference").count(), 0);
  await click("保存录音");
  await p.locator(".recordStudio").getByText("已保存到本机").waitFor();
  // A continuous frequency sweep starts at the SECOND line, not the beginning of the file.
  const sr = 44100;
  let phase = 0;
  const signal = Float32Array.from({ length: 10 * sr }, (_, i) => {
    if (i < 5 * sr) return 0;
    const t = i / sr - 5;
    phase +=
      (2 * Math.PI * 440 * 2 ** ((105 * Math.sin(t * 2.15)) / 1200)) / sr;
    return 0.24 * Math.sin(phase);
  });
  await p
    .locator(".recordStudio input[type=file]")
    .setInputFiles({
      name: "calibration.wav",
      mimeType: "audio/wav",
      buffer: Buffer.from(await voiceWav(signal, sr).arrayBuffer()),
    });
  await p.getByText("calibration.wav").waitFor();
  assert.equal(await btn("音高分析").getAttribute("aria-expanded"), "true");
  await p.getByLabel("参考人声").selectOption("local");
  await panel.locator(".pitchReference").waitFor({ state: "attached" });
  await panel.locator(".pitchIssues").waitFor();
  assert.match(await panel.locator(".pitchBalance").innerText(), /平均绝对偏差/);
  await panel.getByText("录音复练教练").click();
  await btn("复练最长偏差段").waitFor();
  await panel.getByText("录音复练教练").click();
  const issues = await panel.locator(".pitchIssues").innerText();
  console.log(issues);
  assert.match(issues, /偏高/);
  assert.match(issues, /偏低/);
  const graph = p.getByLabel("音高曲线定位");
  await graph.press("Home");
  await graph.press("ArrowRight");
  assert.equal(await p.getByLabel("录音定位").inputValue(), "20");
  await click("放大 3 秒");
  assert.equal(
    Number(await graph.getAttribute("max")) -
      Number(await graph.getAttribute("min")),
    3000,
  );
  await graph.press("End");
  assert.equal(await graph.getAttribute("min"), "0");
  await click("看全段");
  await panel.locator(".pitchIssues button").first().click();
  await btn("暂停回听").waitFor();
  await btn("回听此处").waitFor();
  await shot("pitch-desktop");
  await p.setViewportSize({ width: 390, height: 844 });
  assert.ok(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  await shot("pitch-mobile");
  await p.setViewportSize({ width: 1366, height: 820 });
  await click("重新录制");
  await btn("停止录音").waitFor();
  await p.waitForTimeout(940);
  await click("停止录音");
  await click("音高分析");
  const ref = p.getByLabel("参考人声");
  await ref.selectOption({ index: 2 });
  await panel.getByText(/可比部分没有发现/).waitFor();
  await ref.selectOption("local");
  await ref.selectOption("");
  assert.equal(await panel.locator(".pitchReference").count(), 0);
  await click("音高分析");
  assert.deepEqual(errors, []);
  assert.deepEqual(uploads, []);
  console.log(
    "PASS local pitch, reference offset, both signs, seek, zoom, clip replay, history, short take, mobile and no API uploads",
  );
} finally {
  await b.close();
}
