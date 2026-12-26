import test from "node:test";
import assert from "node:assert/strict";
import { phrases, pronunciation, examples } from "../src/domain/reading/close-reading.ts";
import { sample } from "../src/domain/model.ts";
const verb = ["寄り添っ", "ヨリソッ", "寄り添う", "動詞"];
test("精读按动词词组定位逐字时轴，保留促音与原形", () => {
  const line = {
    jp: "二人 寄り添った",
    kana: "",
    a: 500,
    b: 5000,
    cues: [[3, 1200]],
  };
  const rows = phrases(
    line,
    [
      ["二人", "フタリ", "二人", "名詞"],
      [" ", "", " ", "記号"],
      verb,
      ["た", "タ", "た", "助動詞"],
    ],
    0,
  );
  assert.deepEqual(rows[1], {
    token: verb,
    from: 3,
    to: 8,
    surface: "寄り添った",
    reading: "よりそった",
    start: 1700,
    end: 5000,
  });
  assert.deepEqual(pronunciation("きゃっぷ").beats, ["きゃ", "っ", "ぷ"]);
  assert.equal(pronunciation("きゃっぷ").tips.length, 2);
});
test("跨曲按原形与词性去重，忽略本曲和已取消请求", async () => {
  const song = sample();
  const other = {
    ...song,
    id: "other",
    versions: [...song.versions, ...song.versions],
  };
  let calls = 0;
  const read = async () =>
    ++calls === 1
      ? [["寄り添う", "", "寄り添う", "動詞"]]
      : [["寄り添う", "", "寄り添う", "名詞"]];
  const c = new AbortController();
  const result = await examples([song, other], song.id, verb, read, c.signal);
  assert.equal(result.length, 1);
  assert.equal(result[0].song, other);
  assert.equal(calls, 3);
  c.abort();
  assert.deepEqual(await examples([other], song.id, verb, read, c.signal), []);
  assert.equal(calls, 3);
});
import { tracks, editWordRange } from "../src/domain/lyrics/timeline.ts";
test("试听范围按词界写入，保留内部节奏和其他打点", () => {
  const line = {
    a: 1000,
    b: 3000,
    jp: "あいうえ",
    cues: [
      [0, 0],
      [1, 500],
      [2, 750],
      [3, 1500],
      [4, 2000],
    ],
  };
  const track = tracks(line, [{ start: 0, end: 4, base: line.jp }], 4000);
  const updated = editWordRange(track, 1, 3, 1400, 2200);
  assert.deepEqual(updated.cues, [
    [0, 0],
    [1, 400],
    [2, 600],
    [3, 1200],
    [4, 2000],
  ]);
  assert.equal(updated.a, line.a);
  assert.equal(updated.b, line.b);
  assert.throws(() => editWordRange(track, 1, 3, 1000, 2000));
  assert.throws(() => editWordRange(track, 1, 3, 1600, 3000));
  assert.throws(() => editWordRange(track, 1, 3, 1700, 1600));
});
