import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { join } from "node:path";

const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1366, height: 820 } });
  p.setDefaultTimeout(15000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("request", (r) => {
    if (r.method() === "POST" && r.url().includes("/api/") && !(new URL(r.url()).pathname === "/api/storage" && r.postData() === '{"op":"status"}'))
      errors.push("unexpected upload");
  });
  await p.addInitScript(() => {
    const NativeWorker = window.Worker;
    window.jobs = 0;
    window.activeJobs = 0;
    window.Worker = class extends NativeWorker {
      constructor(url, ...args) {
        const monitor = String(url).endsWith("/pitch-worker.js");
        if (monitor && window.failPitch) throw Error("Worker unavailable");
        super(url, ...args);
        this.monitor = monitor;
        if (monitor) {
          window.jobs++;
          window.activeJobs++;
        }
      }
      terminate() {
        if (this.monitor) window.activeJobs--;
        super.terminate();
      }
    };
    // No permission request or hardware microphone in this browser context.
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: async () => {
        const ctx = new AudioContext();
        await ctx.resume();
        const source = ctx.createOscillator(),
          amp = ctx.createGain(),
          out = ctx.createMediaStreamDestination();
        const vibrato = ctx.createOscillator(),
          range = ctx.createGain();
        vibrato.frequency.value = 2.4;
        range.gain.value = 10;
        vibrato.connect(range).connect(source.frequency);
        source.frequency.value = 440;
        amp.gain.value = 0.2;
        source.connect(amp).connect(out);
        vibrato.start();
        source.start();
        window.mute = (mute) => {
          amp.gain.value = mute ? 0 : 0.2;
        };
        window.input = out.stream;
        return out.stream;
      },
    });
  });
  await p.goto(process.env.TEST_URL || "http://127.0.0.1:5173/", {
    timeout: 60000,
  });
  const button = (name) => p.getByRole("button", { name, exact: true }).first();
  const click = (name) => button(name).click();
  const panel = p.locator(".livePitch");
  const studio = p.locator(".recordStudio");
  const path = panel.locator(".livePitchPlot path");
  const shot = async (name) => {
    if (process.env.PITCH_SHOTS)
      await studio.screenshot({
        path: join(process.env.PITCH_SHOTS, "live-" + name + ".png"),
      });
  };
  await click("开始练习");
  await click("录音对照");
  await p.getByLabel("录音范围").selectOption("整曲");
  await p.getByLabel("跟随原唱录制").uncheck();
  const toggle = p.getByRole("checkbox", { name: "实时音高" });
  assert(await toggle.isChecked());
  await click("开始录音");
  await studio.getByText(/秒后开唱/).waitFor();
  assert.equal(await path.getAttribute("d"), "");
  assert(await toggle.isDisabled());
  await button("停止录音").waitFor();
  await panel.locator("strong").waitFor();
  assert.match(await panel.locator("strong").innerText(), /A4\s*4[2345]\d Hz/);
  await panel.locator(".liveTuner i").waitFor();
  await p.waitForFunction(() =>
    document
      .querySelector(".livePitchPlot path")
      ?.getAttribute("d")
      .includes("M0.0 "),
  );
  await shot("desktop");
  await p.evaluate(() => window.mute(true));
  await panel.getByText("暂无稳定音高").waitFor();
  await p.waitForTimeout(320);
  await p.evaluate(() => window.mute(false));
  await panel.locator("strong").waitFor();
  await p.waitForFunction(
    () =>
      document
        .querySelector(".livePitchPlot path")
        ?.getAttribute("d")
        .split("M").length > 2,
  );
  await p.setViewportSize({ width: 390, height: 844 });
  await panel.scrollIntoViewIfNeeded();
  assert(await studio.evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
  await shot("mobile");
  await click("停止录音");
  await studio.getByText("尚未保存").waitFor();
  assert.equal(await panel.count(), 0);
  assert.equal(await p.evaluate(() => window.activeJobs), 0);
  assert(
    await p.evaluate(() =>
      window.input.getTracks().every((t) => t.readyState === "ended"),
    ),
  );
  await click("保存录音");
  await studio.getByText("已保存到本机").waitFor();
  await toggle.uncheck();
  await click("重新录制");
  await studio.getByText(/秒后开唱/).waitFor();
  assert.equal(await panel.count(), 0);
  await click("取消录音");
  assert.equal(await p.evaluate(() => window.jobs), 1);
  await toggle.check();
  await p.evaluate(() => (window.failPitch = true));
  await click("重新录制");
  await panel.getByText("检测不可用，录音仍在继续").waitFor();
  await p.waitForTimeout(500);
  await click("停止录音");
  await studio.getByText("尚未保存").waitFor();
  assert.equal(await studio.locator(".takeWave path").count(), 2);
  assert.deepEqual(errors, []);
  console.log(
    "PASS countdown, 4s rolling trace, gaps, mobile, cleanup, opt-out, worker failure fallback, no API uploads",
  );
} finally {
  await browser.close();
}
