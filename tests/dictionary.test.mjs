import test from "node:test";
import assert from "node:assert/strict";
import { lookupWord } from "../server/services/study-server.mjs";

test("外部查词仅提交原形，保留日汉义项，排除例句和相似词", async () => {
  const send = async (url) => {
    assert.equal(url.hostname, "dict.youdao.com");
    assert.deepEqual(Object.fromEntries(url.searchParams), {
      le: "ja",
      q: "飲み込む",
    });
    return Response.json({
      newjc: {
        word: {
          head: { hw: "飲み込む", type: "ja2zh-CHS", pjm: "のみこむ" },
          sense: [
            {
              phrList: [
                { jmsy: "吞下。详细说明。", ljT: ["例句"] },
                { jmsy: "吞下。" },
              ],
            },
            { phrList: [{ jmsy: "领会。" }] },
          ],
        },
      },
    });
  };
  assert.deepEqual(await lookupWord("飲み込む", undefined, send), {
    reading: "のみこむ",
    meaning: "吞下；领会",
  });
  assert.equal(
    await lookupWord("紅", undefined, async () =>
      Response.json({
        newjc: {
          word: {
            head: { hw: "紅葉", type: "ja2zh-CHS" },
            sense: [{ phrList: [{ jmsy: "红叶" }] }],
          },
        },
      }),
    ),
    null,
  );
  await assert.rejects(lookupWord("a&le=en", undefined, send), /input/);
  await assert.rejects(
    lookupWord(
      "紅",
      undefined,
      async () => new Response(null, { status: 503 }),
    ),
    /provider/,
  );
});

test("词典只查询指定来源，保留精确词条，拒绝未知来源", async () => {
  const jisho = await lookupWord(
    "駅",
    undefined,
    async (url, init) => {
      assert.equal(url.hostname, "jisho.org");
      assert.deepEqual([...url.searchParams], [["keyword", "駅"]]);
      const agent = new Headers(init.headers).get("user-agent");
      assert.match(agent ?? "", /^UtaNote\b/);
      return Response.json({
        data: [
          {
            japanese: [{ word: "駅長" }],
            senses: [{ english_definitions: ["stationmaster"] }],
          },
          {
            japanese: [{ word: "駅", reading: "えき" }],
            senses: [{ english_definitions: ["station"] }],
          },
        ],
      });
    },
    "Jisho",
  );
  assert.deepEqual(jisho, { meaning: "station", reading: "えき" });
  const jp = await lookupWord(
    "駅",
    undefined,
    async (url) => {
      assert.equal(url.hostname, "www.weblio.jp");
      return new Response(
        '<meta name="description" content="&lt;p style=&#034;test&#034;&gt;駅とは&lt;!--AVOID_CROSSLINK--&gt;鉄道の停車場Weblio国語辞典では…">',
      );
    },
    "Weblio",
  );
  assert.equal(jp.meaning, "駅とは鉄道の停車場");
  await assert.rejects(
    lookupWord("駅", undefined, () => assert.fail(), "unknown"),
    /input/,
  );
});
