import { chromium } from "playwright-core";
import { join } from "node:path";
import assert from "node:assert/strict";
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const btn = (name) => p.getByRole("button", { name, exact: true }).first();
  const click = (name) => btn(name).click();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(14000);
  const snap = async (name, selector) => {
    if (process.env.LIVE2D_SHOTS) {
      await p.waitForTimeout(400);
      await p
        .locator(selector)
        .screenshot({ path: join(process.env.LIVE2D_SHOTS, name + ".png") });
    }
  };
  await p.goto(process.env.TEST_URL || "http://127.0.0.1:5173/", {
    timeout: 45000,
  });
  await p.locator(".companionStage canvas[data-ready=true]").waitFor();
  await click("练歌伴侣");
  await p.getByRole("checkbox", { name: "显示模型水印" }).uncheck();
  await p.keyboard.press("Escape");
  await click("进度如何");
  assert.match(await p.locator(".companionHint").innerText(), /共 3 句/);
  await click("今日建议");
  await click("练哪句");
  await snap("home32", ".hero");
  await click("带我精读");
  await btn("精读 時計").waitFor();
  await click("学习助手");
  const bubble = p.locator(".studyBubble");
  await bubble.waitFor();
  assert.match(await bubble.innerText(), /车站的钟/);
  await btn("恢复跟随").waitFor();
  await p.keyboard.press("Escape");
  await btn("锁定本句").waitFor();
  await click("学习助手");
  await click("语法要点");
  assert.match(await bubble.innerText(), /钟表/);
  await click("先听哪个词");
  await snap("word32", ".study");
  await snap("ask32", ".studyBubble");
  await click("试听「時計」");
  await p.locator(".wordCard").waitFor();
  assert.equal(await bubble.count(), 0);
  await click("练歌模式");
  await p.locator(".stagePartner canvas[data-ready=true]").waitFor();
  const feedback = p.locator(".partnerFeedback");
  await click("还会卡");
  await feedback.waitFor();
  await snap("rate32", ".screen");
  await click("还会卡");
  await feedback.waitFor({ state: "detached" });
  await click("能跟唱");
  await btn("再唱一次").waitFor();
  await click("已唱顺");
  await btn("接着唱下一句").waitFor();
  await click("接着唱下一句");
  await btn("暂停").waitFor();
  await click("暂停");
  assert.match(await p.locator(".lineRating").innerText(), /夕焼け/);
  for (let i = 0; i < 3; i++) await click("重唱本句");
  await btn("精读这句").waitFor();
  await click("精读这句");
  await btn("学习助手").waitFor();
  await p.setViewportSize({ width: 978, height: 722 });
  await click("学习助手");
  await bubble.waitFor();
  assert.match(await bubble.innerText(), /夕焼け/);
  await snap("study32", ".practice");
  await p.keyboard.press("Escape");
  await bubble.waitFor({ state: "detached" });
  await btn("恢复跟随").waitFor();
  await click("首页");
  await p.locator(".companionHint").waitFor();
  await snap("small32", ".hero");
  await click("练歌伴侣");
  await p.getByRole("checkbox", { name: "练习反馈" }).uncheck();
  await p.keyboard.press("Escape");
  await click("继续练习");
  await p.locator(".stagePartner canvas[data-ready=true]").waitFor();
  await click("能跟唱");
  await p.waitForTimeout(400);
  assert.equal(await feedback.count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    "PASS home dialogue, study tips and word card, grades, cancellation, replay, focused study and mute",
  );
} finally {
  await b.close();
}
