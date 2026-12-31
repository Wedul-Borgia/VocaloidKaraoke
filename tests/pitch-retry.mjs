import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { join } from "node:path";
import { voiceWav } from "../src/domain/recording.ts";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1366, height: 820 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message)).on("request", (r) => {
    if (r.method() === "POST" && r.url().includes("/api/") && !(new URL(r.url()).pathname === "/api/storage" && r.postData() === '{"op":"status"}'))
      errors.push("unexpected upload");
  });
  p.setDefaultTimeout(16000);
  await p.addInitScript(() => {
    window.previews = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      window.previews.push([args[1], this.loop, this.loopEnd, args[2]]);
      return start.apply(this, args);
    };
    let n = 0;
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: async () => {
        const ctx = new AudioContext();
        await ctx.resume();
        const source = ctx.createOscillator(),
          amp = ctx.createGain(),
          out = ctx.createMediaStreamDestination();
        source.frequency.value = n++ ? 466.164 : 440;
        amp.gain.value = 0.2;
        source.connect(amp).connect(out);
        source.start();
        window.input = out.stream;
        return out.stream;
      },
    });
  });
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const retry = p.locator(".pitchRetry");
  const shot = async (name) => {
    if (process.env.PITCH_SHOTS)
      await retry.screenshot({
        path: join(process.env.PITCH_SHOTS, "retry-" + name + ".png"),
      });
  };
  await p.goto(process.env.TEST_URL || "http://127.0.0.1:5173/", {
    timeout: 65000,
  });
  await click("开始练习");
  await click("录音对照");
  await p.getByLabel("录音起始句").selectOption("1");
  await p.getByLabel("跟随原唱录制").uncheck();
  await click("开始录音");
  await p.getByText("尚未保存", { exact: true }).waitFor();
  await click("节奏");
  await click("保存录音");
  await p.getByText("已保存到本机", { exact: true }).waitFor();
  const history = p.getByLabel("历史录音");
  const original = await history.inputValue();
  // An isolated frequency step at 6-7s corresponds to 1-2s in this take.
  const sr = 44100;
  let phase = 0;
  const pcm = Float32Array.from({ length: sr * 10 }, (_, i) => {
    if (i < 5 * sr) return 0;
    phase += (2 * Math.PI * (i >= sr * 6 && i < sr * 7 ? 466.164 : 440)) / sr;
    return Math.sin(phase) * 0.2;
  });
  await p.locator(".recordStudio input[type=file]").setInputFiles({
    name: "step.wav",
    mimeType: "audio/wav",
    buffer: Buffer.from(await voiceWav(pcm, sr).arrayBuffer()),
  });
  await p.getByText("step.wav").waitFor();
  await click("音高分析");
  await p.getByLabel("参考人声").selectOption("local");
  await p
    .locator(".pitchIssueRow")
    .getByText("复练", { exact: true })
    .first()
    .click();
  await retry.waitFor();
  assert.match(await retry.innerText(), /偏低 (9[89]|10[0-2]) 音分/);
  await click("参考人声");
  const [offset, loop, end] = await p.evaluate(() => window.previews.at(-1));
  assert(loop && Math.abs(offset - 5.2) < 0.05 && Math.abs(end - 7.6) < 0.05);
  await click("原录音");
  assert(
    Math.abs(
      (await p.evaluate(() => window.previews.at(-1)[0])) - (offset - 5),
    ) < 0.001,
  );
  await p.getByLabel("循环试听").uncheck();
  await click("参考人声");
  assert.equal(await p.evaluate(() => window.previews.at(-1)[1]), false);
  await click("录制片段");
  await retry.getByText(/秒后开唱/).waitFor();
  await retry.locator(".retryResult strong").waitFor();
  const result = await retry.locator(".retryResult").innerText();
  console.log(result);
  assert.match(result, /偏差减少 (9[5-9]|100) 音分/);
  assert.equal(await p.evaluate(() => window.previews.at(-1)[0]), offset);
  assert(
    await p.evaluate(() =>
      window.input.getTracks().every((t) => t.readyState === "ended"),
    ),
  );
  await click("本次复练");
  await click("停止本次复练");
  await shot("desktop");
  await p.setViewportSize({ width: 390, height: 844 });
  assert(await retry.evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
  await shot("mobile");
  await p.keyboard.press("Escape");
  await p.getByRole("alertdialog").waitFor();
  await p.keyboard.press("Escape");
  await p.getByRole("alertdialog").waitFor({ state: "detached" });
  assert(await retry.isVisible());
  await click("另存片段");
  await retry.getByText("已另存到历史录音。").waitFor();
  await click("再练一次");
  await click("取消复练录音");
  await retry.getByText("已另存到历史录音。").waitFor();
  await click("关闭复练");
  assert.equal(await history.inputValue(), original);
  assert.equal(await history.locator("option").count(), 3);
  assert.equal(
    (await p.locator(".takeNotes").getByText(/节奏/).count()) >= 2,
    true,
  );
  const saved = await p.evaluate(
    async () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open("uta-note-recordings");
        req.onsuccess = () => {
          const all = req.result
            .transaction("takes")
            .objectStore("takes")
            .getAll();
          all.onsuccess = () =>
            resolve(
              all.result.map((t) => ({
                id: t.id,
                range: t.range,
                marks: t.marks,
                label: t.label,
                size: t.audio.size,
              })),
            );
          all.onerror = reject;
        };
      }),
  );
  const clip = saved.find((t) => t.label === "音准复练"),
    initial = saved.find((t) => t.id === original);
  assert.equal(saved.length, 2);
  assert.equal(initial.marks.length, 1);
  assert.equal(clip.range.a, Math.round(offset * 1000));
  assert.equal(clip.range.b, Math.round(end * 1000));
  assert(clip.size < initial.size && clip.size > 44);
  console.log(
    "PASS loop/once, reference and original offsets, improvement, separate save, retained marks, Escape, cancellation and mobile",
  );
  // A historical take starts at zero even when its position in the song does not.
  await click("重新录制");
  await p.getByText("尚未保存", { exact: true }).waitFor();
  await click("音高分析");
  await p.getByLabel("参考人声").selectOption(original);
  await p
    .locator(".pitchIssueRow")
    .getByText("复练", { exact: true })
    .first()
    .click();
  await retry.waitFor();
  assert.match(await retry.innerText(), /偏高 (9[89]|10[0-2]) 音分/);
  await click("参考人声");
  const [startAt, cycling, until] = await p.evaluate(() =>
    window.previews.at(-1),
  );
  assert(startAt === 0 && cycling && Math.abs(until - 5) < 0.03);
  await p.getByLabel("跟随参考录制").uncheck();
  const plays = await p.evaluate(() => window.previews.length);
  await click("录制片段");
  await retry.getByText("正在录制复练片段").waitFor();
  await p.waitForTimeout(450);
  await click("停止复练录音");
  await retry.getByText(/可比人声不足/).waitFor();
  assert.equal(await p.evaluate(() => window.previews.length), plays);
  await click("关闭复练");
  await click("放弃复练录音");
  await retry.waitFor({ state: "detached" });
  assert.equal(await history.inputValue(), "");
  await p.getByText("尚未保存", { exact: true }).waitFor();
  console.log(
    "PASS history origin, solo, early stop, discard and unsaved parent",
  );
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
