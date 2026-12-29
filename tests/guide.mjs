import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(12000);
  const btn = (name) => p.getByRole("button", { name, exact: true }).first();
  const click = (name) => btn(name).click();
  const audio = p.locator("audio");
  const jump = (ms) => audio.evaluate((a, t) => (a.currentTime = t / 1000), ms);
  const prompt = p.locator(".guidePrompt");
  const snap = (name) =>
    p.screenshot({
      path: ".test-v126-" + name + ".png",
      animations: "disabled",
      fullPage: true,
    });
  const step = (n) => btn("停止 " + n + "/5").waitFor();
  const setup = async (style) => {
    await click("难句专项");
    await click(style);
  };
  const start = () => click("开始专项");
  const finish = async () => {
    await click("结束本轮");
    await click("完成专项");
  };
  const atWidth = async (width, height) => {
    await p.setViewportSize({ width, height });
    await p.waitForTimeout(180);
    assert(
      await p.evaluate(
        () =>
          document.body.scrollWidth <= innerWidth &&
          [
            ...document.querySelectorAll(
              ".trainingPanel button,.trainingSetup button",
            ),
          ].every((b) => b.scrollWidth <= b.clientWidth + 1),
      ),
      width + "px overflow",
    );
  };
  await p.goto("http://127.0.0.1:5173/", { timeout: 45000 });
  await click("开始练习");
  await btn("播放").waitFor();
  await setup("渐隐歌词");
  assert(await p.getByLabel("每句重复").isDisabled());
  assert.equal(await p.getByLabel("每句重复").inputValue(), "5");
  await p.getByLabel("专项范围").selectOption("指定片段");
  await p.getByLabel("结束句").selectOption("1");
  await p.getByLabel("起始句").selectOption("1");
  assert.equal(await p.locator(".trainingList input").count(), 1);
  await p.getByLabel("每遍间隔").selectOption("0");
  await snap("setup");
  await start();
  await step(1);
  await prompt.getByText("追着晚霞").waitFor();
  await prompt.locator("rt").first().waitFor();
  await jump(10020);
  await step(2);
  assert.equal(await p.locator(".guidePrompt p,.guideStrip p").count(), 0);
  assert(await prompt.locator("rt").count());
  await jump(10020);
  await step(3);
  assert.equal(await p.locator(".guideLine rt").count(), 0);
  assert.equal(
    await prompt.locator(".guideLine").textContent(),
    "夕焼けを追いかけて",
  );
  await jump(10020);
  await step(4);
  for (const line of await p.locator(".guideLine").allTextContents())
    assert.match(line, /＿/);
  await snap("mask");
  await jump(10020);
  await step(5);
  const hidden = async () => {
    assert.equal(await p.locator(".blindCue").count(), 2);
    assert.doesNotMatch(
      await p.locator(".singingRoom").innerText(),
      /夕焼|晚霞|追いかけ/,
    );
  };
  await hidden();
  await p.keyboard.down("h");
  await prompt.getByText("追着晚霞").waitFor();
  await p.keyboard.up("h");
  await hidden();
  await jump(10020);
  await btn("练唱本句").waitFor();
  await hidden();
  await click("精读本句");
  await click("返回专项");
  await hidden();
  await click("播放");
  await step(1);
  await click("停止 1/5");
  await click("跳过本句");
  await click("完成专项");
  await setup("关键词遮挡");
  await start();
  await prompt.locator(".guideLine").filter({ hasText: "＿" }).waitFor();
  await finish();
  await setup("完全脱稿");
  await atWidth(320, 640);
  await atWidth(390, 844);
  await start();
  await btn("停止 1/1").waitFor();
  await atWidth(390, 844);
  await snap("mobile");
  const peek = prompt.getByRole("button", { name: "按住查看原文" });
  await peek.hover();
  await p.mouse.down();
  await prompt.getByText("车站的钟响了").waitFor();
  await p.mouse.up();
  await hidden();
  await atWidth(844, 390);
  await atWidth(1366, 768);
  await p.keyboard.press("f");
  await p.locator(".ktv .blindCue").waitFor();
  assert.equal(await p.locator(".ktvLine").count(), 0);
  await p.keyboard.press("Escape");
  await p.locator(".ktv").waitFor({ state: "detached" });
  await finish();
  await setup("听一句唱一句");
  await p.getByLabel("每句重复").selectOption("3");
  await p.getByLabel("每遍间隔").selectOption("0");
  await start();
  await btn("停止 1/3").waitFor();
  await audio.evaluate((a) => (a.playbackRate = 2));
  await jump(5010);
  await prompt.getByText("轮到你唱").waitFor();
  assert(await audio.evaluate((a) => a.paused));
  await click("暂停");
  const progress = () => p.getByLabel("本句进度").evaluate((el) => el.value);
  const value = await progress();
  await p.waitForTimeout(320);
  assert.equal(await progress(), value);
  await click("播放");
  await snap("echo");
  await btn("停止 2/3").waitFor({ timeout: 4200 });
  await jump(5010);
  await prompt.getByText("轮到你唱").waitFor();
  await click("跳过本句");
  await btn("停止 1/3").waitFor();
  await jump(10020);
  await prompt.getByText("轮到你唱").waitFor();
  await click("精读本句");
  await click("返回专项");
  await btn("练唱本句").waitFor();
  await p.waitForTimeout(2750);
  assert(await audio.evaluate((a) => a.paused));
  await finish();
  assert.deepEqual(errors, []);
  console.log(
    "PASS range, 5 hints, keyword mask, hold and release, mobile, fullscreen, silent response, pause, next, cancel",
  );
} finally {
  await browser.close();
}
