import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseTimed } from "../src/domain/lyrics/lyrics.ts";
import { melody } from "../src/features/player/audio.ts";
import { resolveObjectURL } from "node:buffer";
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage({ viewport: { width: 1280, height: 990 } });
  p.setDefaultTimeout(7500);
  const errors = [];
  p.on("pageerror", (e) => {
    console.error(e);
    errors.push(e.message);
  });
  await p.goto(process.env.TEST_URL || "http://127.0.0.1:5173/");
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await click("开始练习");
  await click("编辑模式");
  await p.locator(".readings .clip").first().waitFor();
  await p.locator(".audioSource summary").click();
  const url = melody();
  await p.getByLabel("选择波形音频").setInputFiles({
    name: "station.wav",
    mimeType: "audio/wav",
    buffer: Buffer.from(await resolveObjectURL(url).arrayBuffer()),
  });
  URL.revokeObjectURL(url);
  await p.locator(".audioTrack canvas").waitFor();
  await p.locator(".audioSource summary").click();
  await p.getByRole("button", { name: "待检查 0" }).waitFor();
  await p.locator(".editingTime").screenshot({ path: ".test-timeline.png" });
  const input = p.getByLabel("分界时间");
  const drag = async (selector, dx) => {
    const el = p.locator(selector).first();
    const box = await el.boundingBox();
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2;
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x + dx, y, { steps: 5 });
    await p.mouse.up();
  };
  await drag(".characters .cut:nth-last-child(7)", 22);
  await p.getByText("已保存", { exact: true }).waitFor();
  const original = await input.inputValue();
  await p.keyboard.press("d");
  assert.notEqual(await input.inputValue(), original);
  await click("撤销");
  assert.equal(await input.inputValue(), original);
  await click("重做");
  await drag(".readings .cut", 14);
  const beat = await input.inputValue();
  await click("试听选段");
  await p.waitForFunction(() => !document.querySelector("audio").paused);
  await p.waitForFunction(() => document.querySelector("audio").paused);
  const middle = p.locator(".characters .cut").nth(3);
  const xBefore = (await middle.boundingBox()).x;
  await drag(".sentences .cut:last-child", -30);
  assert.equal((await middle.boundingBox()).x, xBefore);
  await p.locator(".batchShift summary").click();
  await click("整体偏移");
  await p.getByRole("alert").filter({ hasText: "偏移超出可用时间" }).waitFor();
  await p.getByLabel("偏移毫秒").fill("50");
  await click("偏移本句");
  assert.equal(
    await p.locator(".cueList time").first().innerText(),
    "00:00.050",
  );
  await click("放大时间轴");
  await click("缩小时间轴");
  await click("导出 LRC");
  const [file] = await Promise.all([
    p.waitForEvent("download"),
    click("导出 Ruby"),
  ]);
  const rows = parseTimed(await readFile(await file.path(), "utf8"));
  assert.equal(rows[0].a, 50);
  assert(rows[0].ruby[0].beats?.length);
  await p.reload();
  await click("继续练习");
  await click("编辑模式");
  await p.locator(".readings .cut").first().waitFor();
  assert.equal(
    await p.locator(".cueList time").first().innerText(),
    "00:00.050",
  );
  await p.locator(".cueList .cueTime").first().click();
  await p.locator(".characters .clip").nth(1).click();
  await p.locator("audio").evaluate((a) => (a.currentTime = 0.83));
  await p.keyboard.press("Enter");
  await p.getByText("已保存", { exact: true }).waitFor();
  assert.equal(await p.locator(".characters .clip.picked").innerText(), "時");
  await p
    .locator(".cueList .cueTime")
    .nth(1)
    .click({ modifiers: ["Shift"] });
  await p.locator(".batchShift summary").click();
  await p.getByLabel("偏移毫秒").fill("-20");
  await click("偏移选区 · 2 句");
  assert.deepEqual(
    (await p.locator(".cueList time").allInnerTexts()).slice(0, 2),
    ["00:00.030", "00:04.980"],
  );
  await p.setViewportSize({ width: 375, height: 840 });
  await p.screenshot({ path: ".test-timeline-mobile.png", fullPage: true });
  assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
  console.log(
    "PASS timeline waveform, dragging all tracks, undo, preview, offset, export, persistence, mobile",
    beat,
  );
} finally {
  await b.close();
}
