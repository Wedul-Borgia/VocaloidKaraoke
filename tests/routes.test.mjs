import test from "node:test";
import assert from "node:assert/strict";
import { POST as dictionary } from "../app/api/dictionary/route.js";
import { POST as study } from "../app/api/study/route.js";
import { GET as cover } from "../app/api/cover/route.js";
import { GET as netease } from "../app/api/lyrics/netease/route.js";
import { GET as kugou } from "../app/api/lyrics/kugou/route.js";

const host = "127.0.0.1:5173";
const origin = "http://" + host;
function post(input, headers, signal) {
  return new Request(origin + "/api", {
    method: "POST",
    headers: { host, origin, "content-type": "application/json", ...headers },
    body: JSON.stringify(input),
    signal,
  });
}

test("本机路由拒绝外站和非本机来源，限制请求类型与长度", async () => {
  for (const route of [dictionary, study]) {
    for (const headers of [
      { origin: "http://localhost:5173" },
      { host: "example.org:5173", origin: "http://example.org:5173" },
      { "content-type": "text/plain" },
    ]) {
      assert.equal((await route(post({}, headers))).status, 403);
    }
    const oversized = await route(
      post({ base: "駅", pad: "a".repeat(120000) }),
    );
    assert.equal(oversized.status, 502);
    assert.deepEqual(await oversized.json(), { error: "input" });
  }
  for (const route of [netease, kugou, cover]) {
    for (const headers of [
      { host, "sec-fetch-site": "cross-site" },
      { host: "example.org" },
    ]) {
      const req = new Request(origin + "/api?q=test&key=yt:M7lc1UVf-VE", {
        headers,
      });
      assert.equal((await route(req)).status, 400);
    }
  }
});

test("词卡路由只传原形，保留 Jisho 标识、取消信号与错误格式", async (t) => {
  const stop = new AbortController();
  let upstream;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    upstream = { url, init };
    return Response.json({ data: [] });
  });
  const input = { source: "Jisho", base: "駅", sentence: "unused" };
  const r = await dictionary(post(input, {}, stop.signal));
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("cache-control"), "no-store");
  assert.deepEqual(await r.json(), { entry: null });
  assert.deepEqual([...upstream.url.searchParams], [["keyword", "駅"]]);
  assert.match(upstream.init.headers["User-Agent"], /^UtaNote/);
  stop.abort();
  assert.equal(upstream.init.signal.aborted, true);
});

test("学习路由保留整曲结果，区分输入错误、超时与上游拒绝", async (t) => {
  const invalid = await study(post({ mode: "deepRead" }));
  assert.deepEqual(await invalid.json(), { error: "input" });
  const input = {
    mode: "deepRead",
    model: "deepseek-flash",
    key: "dummy-key",
    prompt: "示例",
  };
  const send = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ choices: [{ message: { content: "{}" } }] }),
  );
  const response = await study(post(input));
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), {
    result: { raw: "{}", truncated: false },
  });
  send.mock.mockImplementation(async () => {
    throw new DOMException("timeout", "TimeoutError");
  });
  const timeout = await study(post(input));
  assert.equal(timeout.status, 502);
  assert.deepEqual(await timeout.json(), { error: "timeout" });
  send.mock.mockImplementation(async () => new Response(null, { status: 403 }));
  const refused = await study(post(input));
  assert.deepEqual(await refused.json(), { error: "key" });
});

test("封面路由保留图片字节和私有缓存策略", async (t) => {
  const bytes = new Uint8Array([255, 216, 255, 217]);
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(bytes, { headers: { "content-type": "image/jpeg" } }),
  );
  const response = await cover(
    new Request(origin + "/api/cover?key=yt:M7lc1UVf-VE", {
      headers: { host },
    }),
  );
  assert.equal(response.headers.get("cache-control"), "private, max-age=86400");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("content-type"), "image/jpeg");
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), bytes);
});
