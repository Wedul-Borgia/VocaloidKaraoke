import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { melody } from "../src/features/player/audio.ts";
import { resolveObjectURL } from "node:buffer";
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage({ viewport: { width: 1330, height: 1080 } });
  p.setDefaultTimeout(6000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await p.goto(process.env.TEST_URL || "http://127.0.0.1:5173/");
  await click("开始练习");
  await p.locator(".modeSwitch").waitFor();
  assert.equal(await p.locator(".modeSwitch button").count(), 3);
  await click("编辑模式");
  await p.locator(".cueList .cueTime").nth(1).click();
  await p.locator(".readings .clip").first().waitFor();
  const url = melody();
  await p.getByLabel("选择波形音频").setInputFiles({
    name: "song.wav",
    mimeType: "audio/wav",
    buffer: Buffer.from(await resolveObjectURL(url).arrayBuffer()),
  });
  URL.revokeObjectURL(url);
  await p.locator(".audioTrack canvas").waitFor();
  await click("放大时间轴");
  await click("收起时间轴");
  assert(await p.locator(".trackGrid").isHidden());
  await p.locator(".lyrics .sung-char[data-offset='0']").last().click();
  const sound = p.getByLabel("平假名读音");
  await sound.fill("あさ");
  await click("展开时间轴");
  assert.equal(await sound.inputValue(), "あさ");
  assert.equal(
    await p.locator(".trackBody").evaluate((el) => el.style.width),
    "200%",
  );
  await p.locator(".audioTrack canvas").waitFor();
  await click("保存本处");
  await p
    .locator(".readings .clip")
    .first()
    .getByText("あ", { exact: true })
    .waitFor();

  await p.locator(".sentences .clip").click();
  await click("+10 ms");
  const at = () => p.locator(".cueList .selected time").innerText();
  assert.equal(await at(), "00:05.010");
  await click("收起时间轴");
  await click("撤销");
  assert.equal(await at(), "00:05.000");
  await click("撤销");

  assert.notEqual(await sound.inputValue(), "あさ");
  await click("重做");
  assert.equal(await sound.inputValue(), "あさ");

  await p.locator('.cueRow.selected [data-action="编辑"]').click();
  await p.getByLabel("中文译文").fill("测试译文");
  await click("保存本句");
  await p.getByText("已保存", { exact: true }).waitFor();
  await p.reload();
  await click("继续练习");
  await click("编辑模式");
  await p.locator(".cueList .cueTime").nth(1).click();
  assert(await p.locator(".trackGrid").isHidden());
  await p.locator('.cueRow.selected [data-action="编辑"]').click();
  assert.equal(await p.getByLabel("中文译文").inputValue(), "测试译文");
  await click("关闭句子编辑");
  await click("展开时间轴");
  await click("全屏编辑");
  await p.getByRole("button", { name: "退出全屏编辑" }).waitFor();
  await click("退出全屏编辑");
  await p.setViewportSize({ width: 375, height: 812 });
  assert(await p.locator(".alignButton").isHidden());
  assert(await p.locator('[aria-label="全屏编辑"]').isHidden());
  await click("收起时间轴");
  assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
  console.log(
    "PASS merged editor, waveform, word and timing history, collapse, reload, translation, fullscreen and mobile",
  );
} finally {
  await b.close();
}
