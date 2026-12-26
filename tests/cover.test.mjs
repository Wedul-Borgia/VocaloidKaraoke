import test from "node:test";
import assert from "node:assert/strict";
import { videoCover } from "../server/services/cover-server.mjs";
import { sample, validate } from "../src/domain/model.ts";
test("封面按平台固定地址请求，忽略不受信任的图片地址", async () => {
  const image = async (url) => {
    assert.equal(url.href, "https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg");
    return new Response(new Uint8Array([1]), {
      headers: { "content-type": "image/jpeg" },
    });
  };
  assert.equal(
    (await videoCover("yt:abcdefghijk", undefined, image)).type,
    "image/jpeg",
  );
  const meta = async () =>
    Response.json({ code: 0, data: { pic: "https://example.org/bfs/x.jpg" } });
  await assert.rejects(videoCover("av123:1", undefined, meta), /image/);
  await assert.rejects(
    videoCover("https://example.org", undefined, meta),
    /key/,
  );
});
test("封面备份仅允许内嵌 JPEG，旧歌曲不要求封面", () => {
  const song = sample(),
    data = { version: 1, songs: [song] };
  validate(data);
  song.cover = "data:image/jpeg;base64,/9j/2Q==";
  validate(data);
  song.cover = "https://example.org/image.jpg";
  assert.throws(() => validate(data));
});
