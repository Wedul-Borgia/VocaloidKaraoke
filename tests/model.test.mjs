import test from "node:test";
import assert from "node:assert/strict";
import { videoKey, clock, time, validate, lrc, sample } from "../src/domain/model.ts";
test("B站分 P 与 YouTube 地址", () => {
  assert.equal(
    videoKey("https://www.bilibili.com/video/BV1234567890/?p=3"),
    "BV1234567890:3",
  );
  assert.equal(
    videoKey("https://youtu.be/12345678901?t=10"),
    videoKey("https://www.youtube.com/watch?v=12345678901"),
  );
  assert.throws(() =>
    videoKey("https://youtube.com.example.org/watch?v=12345678901"),
  );
});
test("时间轴与多时间戳", () => {
  assert.equal(time(clock(92100, true)), 92100);
  assert.throws(() => time("02:61"));
  const rows = lrc("[00:01.05][00:04]abc\n[00:03.1]b");
  assert.deepEqual(
    rows.map((l) => [l.a, l.b]),
    [
      [1050, 3100],
      [3100, 4000],
      [4000, 0],
    ],
  );
});
test("导入校验", () => {
  const s = sample();
  assert.equal(validate({ version: 1, songs: [s] }).length, 1);
  assert.throws(() => validate({ version: 1, songs: [s, s] }));
  s.versions[0].url = "javascript:void(0)";
  assert.throws(() => validate({ version: 1, songs: [s] }));
});
test("校准可选并限定为 ±5000 整数毫秒", () => {
  const data = { version: 1, songs: [sample()] };
  const version = data.songs[0].versions[0];
  assert.doesNotThrow(() => validate(data));
  for (const value of [-5000, 0, 800, 5000]) {
    version.lyricLeadMs = value;
    assert.equal(validate(data)[0].versions[0].lyricLeadMs, value);
  }
  for (const value of [-5001, 5001, 1.5, "800", null]) {
    version.lyricLeadMs = value;
    assert.throws(() => validate(data));
  }
});
