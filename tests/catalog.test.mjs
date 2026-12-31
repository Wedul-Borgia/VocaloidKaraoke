import test from "node:test";
import assert from "node:assert/strict";
import { sample } from "../src/domain/model.ts";
import { catalog, findSongs, readingLine } from "../src/domain/catalog.ts";

test("曲库以歌曲计数，按同一版本组合匹配关键词和练习进度", () => {
  const s = sample();
  s.alias = "ＭＩＫＵ";
  const v = s.versions[0];
  v.lines[0].grade = "已唱顺";
  v.lines[1].grade = "能跟唱";
  v.lines[2].grade = "还会卡";
  v.lines[2].date = 1000;
  const other = {
    ...v,
    key: "yt:12345678901",
    label: "原唱",
    visited: 100,
    lines: [],
  };
  s.versions.push(other);
  const entries = catalog([s]);
  const search = (query = "", collection = "全部歌曲") =>
    findSongs(entries, query, "", collection, "最近练习");
  assert.deepEqual(search().counts, {
    全部歌曲: 1,
    待复习: 1,
    缺歌词: 1,
    多版本: 1,
  });
  assert.equal(search().results[0].selected.v, other);
  assert.equal(search("miku 伴奏").results[0].selected.v, v);
  assert.equal(search("原唱 本地示例").results.length, 0);
  assert.equal(search("youtube", "待复习").results.length, 0);
  const { selected } = search("", "待复习").results[0];
  assert.deepEqual(
    [selected.total, selected.rated, selected.pending, selected.review],
    [3, 3, 2, v.lines[2]],
  );
  assert.equal(search("", "缺歌词").results[0].selected.v, other);
  assert.equal(s.versions[0], v);
});
test("首页精读按歌词校准取句，间奏定位到下一句", () => {
  const v = sample().versions[0];
  v.pos = 4900;
  v.lyricLeadMs = 150;
  assert.equal(readingLine(v), v.lines[1]);
  v.pos = 2500;
  v.lines[0].b = 2000;
  assert.equal(readingLine(v), v.lines[1]);
  v.lines = [];
  assert.equal(readingLine(v), undefined);
});

test("曲库兼容平假名、片假名、半角浊音，歌名按自然数字排序", () => {
  const songs = ["ガラス10", "がらす2"].map((name) => ({ ...sample(), name }));
  const entries = catalog(songs);
  for (const q of ["がらす", "ガラス", "ｶﾞﾗｽ"]) {
    assert.deepEqual(
      findSongs(entries, q, "", "全部歌曲", "歌名排序").results.map(
        (r) => r.s.name,
      ),
      ["がらす2", "ガラス10"],
    );
  }
});
