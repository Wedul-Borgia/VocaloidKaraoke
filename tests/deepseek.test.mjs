import { test } from "node:test";
import assert from "node:assert/strict";
import { deepRead } from "../server/services/study-server.mjs";
const input = {
  model: "deepseek-flash",
  key: "dummy-key",
  prompt: "日语歌词 JSON",
  note: "PRIVATE",
};
test("整曲 DeepSeek 请求固定地址，密钥仅用于鉴权，保留截断结果", async () => {
  let calls = 0;
  const result = await deepRead(input, undefined, async (url, init) => {
    calls++;
    assert.equal(url, "https://api.deepseek.com/chat/completions");
    assert.equal(init.headers.Authorization, "Bearer dummy-key");
    assert(!init.body.includes(input.key) && !init.body.includes(input.note));
    assert.equal(init.redirect, "error");
    const body = JSON.parse(init.body);
    assert.equal(body.response_format.type, "json_object");
    assert.equal(body.messages[1].content, input.prompt);
    return Response.json({
      choices: [
        { finish_reason: "length", message: { content: '{"lines":[' } },
      ],
      usage: { total_tokens: 500 },
    });
  });
  assert.equal(calls, 1);
  assert.deepEqual(result, { raw: '{"lines":[', truncated: true, tokens: 500 });
});
test("无效参数、授权、额度和限流错误不回显上游内容", async () => {
  for (const [status, error] of [
    [401, "key"],
    [402, "balance"],
    [429, "limit"],
    [500, "provider"],
  ]) {
    await assert.rejects(
      deepRead(
        input,
        undefined,
        async () => new Response(input.key, { status }),
      ),
      { message: error },
    );
  }
  await assert.rejects(deepRead({ ...input, key: "" }), { message: "input" });
  await assert.rejects(deepRead({ ...input, model: "other" }), {
    message: "input",
  });
});
