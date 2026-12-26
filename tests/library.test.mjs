import assert from "node:assert/strict";
import test from "node:test";
import { sample, videoKey } from "../src/domain/model.ts";
import {
  libraryIndex,
  mergeBackup,
  parseBackup,
  planImport,
} from "../src/domain/library.ts";

function song(id, bv) {
  const s = sample();
  s.id = id;
  const v = s.versions[0];
  v.url = "https://www.bilibili.com/video/" + bv;
  v.key = videoKey(v.url);
  return s;
}

test("待复习片段优先，取消自评后恢复最近播放的版本", () => {
  const old = sample();
  const recent = song("new", "BV1234567890");
  recent.versions[0].visited = 100;
  const line = old.versions[0].lines[0];
  line.grade = "还会卡";
  const songs = [old, recent];
  assert.equal(libraryIndex(songs).recent.s, old);
  line.grade = "";
  assert.equal(libraryIndex(songs).recent.s, recent);
  assert.equal(songs[0], old);
});

test("旧备份继承校准值，显式归零优先，跨歌曲重复视频不导入", () => {
  const current = song("a", "BV1234567890");
  current.versions[0].lyricLeadMs = 800;
  const songs = [current];
  const { versions } = libraryIndex(songs);
  const restore = (s) =>
    parseBackup(JSON.stringify({ version: 1, songs: [s] }), versions)[0];
  const replacement = restore(song("a", "BV1234567890"));
  assert.equal(replacement.versions[0].lyricLeadMs, 800);
  replacement.versions[0].lyricLeadMs = 0;
  assert.equal(restore(replacement).versions[0].lyricLeadMs, 0);
  const added = song("b", "BV1234567891");
  const plan = planImport(songs, versions, [replacement, added]);
  assert.deepEqual(mergeBackup(songs, plan, false), [current, added]);
  assert.deepEqual(mergeBackup(songs, plan, true), [added, replacement]);
  const duplicate = song("c", "BV1234567890");
  const skipped = planImport(songs, versions, [duplicate]);
  assert.deepEqual(skipped.duplicateVideos, [duplicate]);
  assert.deepEqual(mergeBackup(songs, skipped, true), songs);
  assert.throws(() => parseBackup('{"version":2,"songs":[]}', versions));
});
