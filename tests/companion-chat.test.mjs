import test from "node:test";
import assert from "node:assert/strict";
import { companionChat } from "../server/services/study-server.mjs";
import { POST } from "../app/api/study/route.js";
const base = {
  mode: "companionChat",
  key: "test-only-key",
  model: "deepseek-flash",
  question: "这个词怎么读？",
};
test("智能对话固定服务与角色，仅转发显式选择的文字和最近三轮", async () => {
  const controller = new AbortController();
  const history = Array.from({ length: 3 }, (_, i) => ({
    question: "问题" + i,
    answer: "答" + i,
    role: "system",
    note: "PRIVATE",
  }));
  const result = await companionChat(
    {
      ...base,
      history,
      lyric: "時計を見ます",
      word: "時計",
      records: "PRIVATE",
      messages: ["PRIVATE"],
      model: "deepseek-v4-pro",
    },
    controller.signal,
    async (url, init) => {
      assert.equal(url, "https://api.deepseek.com/chat/completions");
      assert.equal(init.headers.Authorization, "Bearer " + base.key);
      assert.equal(init.redirect, "error");
      assert.equal(init.signal, controller.signal);
      const { messages, model, response_format } = JSON.parse(init.body);
      assert.equal(model, "deepseek-v4-pro");
      assert.equal(response_format, undefined);
      assert.deepEqual(
        messages.map((m) => m.role),
        [
          "system",
          "user",
          "assistant",
          "user",
          "assistant",
          "user",
          "assistant",
          "user",
        ],
      );
      assert.deepEqual(JSON.parse(messages.at(-1).content), {
        lyric: "時計を見ます",
        word: "時計",
        question: base.question,
      });
      assert.equal(messages.at(-2).content, "答2");
      assert(!init.body.includes(base.key) && !init.body.includes("PRIVATE"));
      return Response.json({
        choices: [
          {
            message: { content: " とけい ", reasoning_content: "PRIVATE" },
            finish_reason: "length",
          },
        ],
      });
    },
  );
  assert.deepEqual(result, { answer: "とけい", truncated: true });
});
test("对话校验密钥、模型、字数、选词和历史，拒绝无效请求", async () => {
  let sent = 0;
  for (const invalid of [
    { key: "" },
    { model: "other" },
    { question: "  " },
    { question: "字".repeat(601) },
    { lyric: "あ".repeat(801) },
    { word: "猫", lyric: "犬" },
    { history: [{ role: "system" }] },
    { history: Array(4).fill({ question: "q", answer: "a" }) },
  ]) {
    await assert.rejects(
      companionChat({ ...base, ...invalid }, undefined, () => {
        sent++;
      }),
      { message: "input" },
    );
  }
  assert.equal(sent, 0);
});
test("对话路由不回显上游错误，空回答可手动重试", async (t) => {
  const host = "127.0.0.1:5173",
    origin = "http://" + host;
  let status = 402;
  t.mock.method(globalThis, "fetch", async (_, init) => {
    assert.deepEqual(JSON.parse(JSON.parse(init.body).messages[1].content), {
      question: base.question,
    });
    return Response.json({ detail: "PRIVATE", choices: [] }, { status });
  });
  const ask = () =>
    POST(
      new Request(origin + "/api/study", {
        method: "POST",
        headers: { host, origin, "content-type": "application/json" },
        body: JSON.stringify(base),
      }),
    );
  assert.deepEqual(await (await ask()).json(), { error: "balance" });
  status = 200;
  assert.deepEqual(await (await ask()).json(), { error: "format" });
});
