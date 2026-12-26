import { chromium } from "playwright-core";
import { melody } from "../src/features/player/audio.ts";
import { resolveObjectURL } from "node:buffer";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1150, height: 820 } });
  p.setDefaultTimeout(10000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const requests = [];
  p.on("request", (r) => {
    if (r.method() === "POST") requests.push(r.url());
  });
  await p.goto(process.env.TEST_URL || "http://127.0.0.1:5173/");
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await click("开始练习");
  await p.locator(".lyricTool input[type=file]").setInputFiles({
    name: "test.lrc",
    mimeType: "text/plain",
    buffer: Buffer.from(
      "[00:00.150]二人で歩こう\n[00:05.150]明日も一緒に\n[00:10.150]空を見上げる\n[00:15]",
    ),
  });
  await click("加入当前版本");
  await click("编辑模式");
  await click("智能对齐");
  const [chooser] = await Promise.all([
    p.waitForEvent("filechooser"),
    click("选择本地音频"),
  ]);
  const url = melody();
  await chooser.setFiles({
    name: "station.wav",
    mimeType: "audio/wav",
    buffer: Buffer.from(await resolveObjectURL(url).arrayBuffer()),
  });
  URL.revokeObjectURL(url);
  await p.locator(".audioTrack canvas").waitFor();
  await click("开始分析");
  const modal = p.locator(".alignDialog");
  await modal.getByText(/将更新 3/).waitFor();
  await modal.screenshot({ path: ".test-align.png" });
  const views = modal.getByRole("group", { name: "筛选对齐建议" });
  await views.getByRole("button", { name: "冲突 0", exact: true }).click();
  await modal.getByText("没有符合此筛选条件的建议。").waitFor();
  assert.equal(await modal.locator(".alignRow").count(), 0);
  assert(await modal.getByRole("button", { name: "应用对齐" }).isEnabled());
  await views.getByRole("button", { name: "变更与冲突 3" }).click();
  assert.equal(await modal.locator(".alignRow input:checked").count(), 3);
  await click("原句 1");
  await modal.getByText("停止", { exact: true }).waitFor();
  await click("调整后 1");
  await click("取消");
  const times = () => p.locator(".cueList time").allInnerTexts();
  assert.deepEqual(await times(), ["00:00.150", "00:05.150", "00:10.150"]);
  await click("智能对齐");
  await click("开始分析");
  await modal.getByText(/将更新 3/).waitFor();
  await modal.getByLabel("策略").selectOption("整段平移");
  await modal.getByText(/建议偏移 -150 ms/).waitFor();
  await modal.getByLabel("策略").selectOption("逐句校准");
  await click("清空");
  assert(await modal.getByRole("button", { name: "应用对齐" }).isDisabled());
  await click("全选");
  await p.setViewportSize({ width: 375, height: 820 });
  assert(await modal.evaluate((el) => el.scrollWidth <= el.clientWidth));
  await click("应用对齐");
  await p.getByText("已保存", { exact: true }).waitFor();
  assert.deepEqual(await times(), ["00:00.000", "00:05.000", "00:10.000"]);
  await click("撤销");
  assert.equal((await times())[0], "00:00.150");
  await click("重做");
  await p.getByText("已保存", { exact: true }).waitFor();
  await p.reload();
  await click("继续练习");
  await click("编辑模式");
  await p.locator(".cueList time").first().waitFor();
  assert.equal((await times())[0], "00:00.000");
  assert.deepEqual(requests, []);
  assert.deepEqual(errors, []);
  console.log(
    "PASS offline alignment preview, A/B, cancel, apply, undo, reload, mobile",
  );
} finally {
  await browser.close();
}
