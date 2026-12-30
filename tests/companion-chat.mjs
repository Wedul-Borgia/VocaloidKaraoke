import { chromium } from "playwright-core";
import { join } from "node:path";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  p.setDefaultTimeout(13000);
  const errors = [],
    calls = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const btn = (name, root = p) =>
    root.getByRole("button", { name, exact: true }).first();
  const click = (name, root) => btn(name, root).click();
  const chat = p.getByRole("dialog", { name: "Miku 智能对话" });
  const input = chat.getByLabel("对话内容");
  const shot = async (name, root = chat) => {
    if (process.env.CHAT_SHOTS)
      await root.screenshot({
        path: join(process.env.CHAT_SHOTS, name + ".png"),
      });
  };
  const answer =
    "「時計」读作 とけい，意思是钟表。\n\n试着把它分成 と・け・い 三拍，再把后两拍连起来读。";
  await p.route("**/api/study", async (r) => {
    const body = r.request().postDataJSON();
    calls.push(body);
    if (body.question === "失败")
      return r.fulfill({ status: 502, json: { error: "balance" } });
    if (body.question === "取消") {
      await new Promise((done) => setTimeout(done, 850));
      await r.fulfill({ json: { answer: "过期回复" } }).catch(() => {});
      return;
    }
    return r.fulfill({
      json: { answer: body.question === "纯文本" ? "<b>纯文本</b>" : answer },
    });
  });
  await p.goto(process.env.TEST_URL || "http://127.0.0.1:5173/", {
    timeout: 65000,
  });
  await p
    .locator(".companionStage canvas[data-ready=true]")
    .waitFor({ timeout: 40000 });
  await click("问 Miku");
  await chat.waitFor();
  await shot("chat-first");
  assert.ok(await btn("发送", chat).isDisabled());
  await click("设置", chat);
  await p.getByLabel("DeepSeek API Key").fill("test-only-key");
  await p.getByRole("checkbox", { name: "在此浏览器记住密钥和模型" }).uncheck();
  await p.locator("dialog select").first().selectOption("deepseek-v4-pro");
  await click("保存设置");
  await chat.getByText("DeepSeek · V4 Pro").waitFor();
  await click("怎么练好日语长音？", chat);
  assert.equal(calls.length, 0);
  await input.press("Shift+Enter");
  assert.ok((await input.inputValue()).includes("\n"));
  await input.fill("纯文本");
  await input.press("Enter");
  await chat.getByText("<b>纯文本</b>").waitFor();
  assert.deepEqual(Object.keys(calls[0]).sort(), [
    "history",
    "key",
    "mode",
    "model",
    "question",
  ]);
  assert.equal(calls[0].model, "deepseek-v4-pro");
  assert.equal(calls[0].mode, "companionChat");
  for (let i = 0; i < 4; i++) {
    await input.fill("继续" + i);
    await click("发送", chat);
    await chat
      .locator(".chatReply")
      .nth(i + 1)
      .waitFor();
  }
  assert.equal(calls.at(-1).history.length, 3);
  assert.equal(calls.at(-1).history[0].question, "继续0");
  await click("清空", chat);
  await input.fill("失败");
  await click("发送", chat);
  await chat.getByText("DeepSeek 账户余额不足。").waitFor();
  assert.equal(await input.inputValue(), "失败");
  await click("重新发送", chat);
  await chat.getByText("DeepSeek 账户余额不足。").waitFor();
  assert.equal(calls.at(-1).question, "失败");
  await input.fill("取消");
  await click("发送", chat);
  await click("停止生成", chat);
  await input.fill("继续练习");
  await click("发送", chat);
  await chat.locator(".chatReply").waitFor();
  await p.waitForTimeout(950);
  assert.equal(await chat.getByText("过期回复").count(), 0);
  await p.keyboard.press("Escape");
  await chat.waitFor({ state: "hidden" });
  await click("问 Miku");
  await input.fill("取消");
  await click("发送", chat);
  await click("关闭智能对话");
  await click("问 Miku");
  assert.equal(await chat.locator(".chatReply").count(), 0);
  await click("关闭智能对话");
  await click("开始练习");
  await click("问 Miku");
  await chat.getByRole("checkbox").uncheck();
  await input.fill("你好");
  await click("发送", chat);
  await chat.locator(".chatReply").waitFor();
  assert.equal(calls.at(-1).history.length, 0);
  assert(!("lyric" in calls.at(-1)));
  await click("关闭智能对话");
  await click("学习模式");
  await click("学习助手");
  await click("智能对话");
  await chat.waitFor();
  await input.fill("時計怎么读？练唱时要注意什么？");
  await click("发送", chat);
  await chat.locator(".chatReply").waitFor();
  assert.equal(calls.at(-1).lyric, "駅の時計が鳴る");
  assert.ok(!("word" in calls.at(-1)));
  await shot("chat-answer");
  await click("关闭智能对话");
  await btn("锁定本句").waitFor();
  await click("精读 時計");
  await click("问 Miku");
  await input.fill("这个词是什么意思？");
  await click("发送", chat);
  await chat.locator(".chatReply").waitFor();
  assert.equal(calls.at(-1).word, "時計");
  await click("关闭智能对话");
  assert.deepEqual(errors, []);
  assert.equal(
    await p.evaluate(() => localStorage.getItem("uta:deepseek:profile")),
    null,
  );
  console.log(
    "PASS opt-in chat, settings, plain text, bounded context, errors, cancellation, practice, study, selected word",
  );
} finally {
  await browser.close();
}
