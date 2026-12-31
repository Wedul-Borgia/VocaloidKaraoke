import { chromium } from "playwright-core";
import { join } from "node:path";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1366, height: 860 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message)).on("request", (r) => {
    if (r.method() === "POST" && r.url().includes("/api/") && !(new URL(r.url()).pathname === "/api/storage" && r.postData() === '{"op":"status"}'))
      errors.push("unexpected upload");
  });
  p.setDefaultTimeout(17000);
  await p.addInitScript(() => {
    window.mics = [];
    window.plays = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      const pcm = this.buffer?.getChannelData(0);
      window.plays.push({
        offset: args[1],
        when: args[0],
        duration: args[2],
        first:
          pcm?.findIndex((x) => Math.abs(x) > 0.01) / this.buffer.sampleRate,
      });
      return start.apply(this, args);
    };
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: async () => {
        const ctx = new AudioContext();
        await ctx.resume();
        const src = ctx.createOscillator(),
          amp = ctx.createGain(),
          out = ctx.createMediaStreamDestination();
        amp.gain.value = window.mics.length ? 0.2 : 0;
        amp.gain.setValueAtTime(0.2, ctx.currentTime + 2.2);
        src.connect(amp).connect(out);
        src.start();
        window.mics.push(out.stream);
        return out.stream;
      },
    });
  });
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const ui = p.locator(".recordStudio"),
    cal = p.locator(".recordCalibration"),
    mic = p.locator(".micCheck");
  const shot = async (el, name) => {
    if (process.env.PITCH_SHOTS)
      await el.screenshot({
        path: join(process.env.PITCH_SHOTS, "cal-" + name + ".png"),
      });
  };
  const released = () =>
    p.evaluate(() =>
      window.mics.every((m) =>
        m.getTracks().every((t) => t.readyState === "ended"),
      ),
    );
  const wav = async () => {
    const file = p.waitForEvent("download");
    await click("导出 WAV");
    return readFile(await (await file).path());
  };
  await p.goto(process.env.TEST_URL || "http://127.0.0.1:5173/", {
    timeout: 80000,
  });
  await click("开始练习");
  await click("录音对照");
  await click("麦克风检测");
  assert.equal(await p.evaluate(() => window.mics.length), 0);
  await click("开始检测");
  await mic.getByText("请保持安静").waitFor();
  await mic.getByText("现在请试唱").waitFor();
  await mic.getByText("检测完成").waitFor();
  console.log(await mic.locator(".micTestLevel").innerText());
  assert(await released());
  await shot(mic, "mic");
  await click("重新检测");
  await mic.getByText("请保持安静").waitFor();
  await p.keyboard.press("Escape");
  await mic.waitFor({ state: "detached" });
  assert(await released());
  await p.getByLabel("录音起始句").selectOption("1");
  await p.getByLabel("跟随原唱录制").uncheck();
  await click("开始录音");
  await ui.getByText("尚未保存", { exact: true }).waitFor();
  await p.getByLabel("录音定位").press("ArrowRight");
  await click("节奏");
  await click("保存录音");
  await ui.getByText("已保存到本机", { exact: true }).waitFor();
  const original = await wav();
  await click("录音校准");
  const slider = p.getByLabel("录音时间偏移");
  await click("提前 10 ms");
  assert.equal(await slider.inputValue(), "-10");
  await click("重置");
  const rect = await cal.locator(".calDrag").boundingBox();
  await p.mouse.move(rect.x + rect.width / 2, rect.y + 40);
  await p.mouse.down();
  await p.mouse.move(rect.x + rect.width * 0.56, rect.y + 40, { steps: 4 });
  await p.mouse.up();
  assert.equal(await slider.inputValue(), "300");
  await click("校准前试听");
  await click("校准后试听");
  const [a, b, c, d] = await p.evaluate(() => window.plays.slice(-4));
  assert.equal(a.offset, 5);
  assert.equal(b.offset, 0);
  assert.equal(c.offset, 5);
  assert(Math.abs(d.when - c.when - 0.3) < 0.001);
  await shot(cal, "desktop");
  await p.setViewportSize({ width: 390, height: 844 });
  assert(await cal.evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
  await shot(cal, "mobile");
  await click("应用校准");
  await click("保存校准");
  await ui.getByText("已保存到本机", { exact: true }).waitFor();
  assert((await wav()).equals(original));
  await click("播放录音");
  await p.getByRole("button", { name: "暂停录音", exact: true }).waitFor();
  const { first } = await p.evaluate(() => window.plays.at(-1));
  assert(Math.abs(first - 0.3) < 0.01);
  await click("暂停录音");
  await click("音高分析");
  await p.locator(".pitchTrust").waitFor();
  assert.match(await p.locator(".pitchSummary").innerText(), /0\.3\d 秒/);
  await click("音高分析");
  await p.keyboard.press("Escape");
  await ui.waitFor({ state: "detached" });
  await click("录音对照");
  await p.getByLabel("历史录音").selectOption({ index: 1 });
  await click("录音校准 · 延后 300 ms");
  assert.equal(await slider.inputValue(), "300");
  await click("重置");
  await click("提前 10 ms");
  await click("校准后试听");
  assert(
    Math.abs((await p.evaluate(() => window.plays.at(-1).offset)) - 0.01) <
      0.001,
  );
  await cal.getByRole("button", { name: "取消", exact: true }).click();
  await click("录音校准 · 延后 300 ms");
  await click("重置");
  await click("应用校准");
  await click("保存校准");
  await ui.getByText("已保存到本机", { exact: true }).waitFor();
  assert((await wav()).equals(original));
  assert.deepEqual(errors, []);
  console.log(
    "PASS mic opt-in/cleanup, drag, both offsets, A/B sync, alignment, pitch, reload, reset, raw WAV, mobile",
  );
} finally {
  await browser.close();
}
