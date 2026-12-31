import test from "node:test";
import assert from "node:assert/strict";
import {localVersions, withMedia, subtitles} from "../src/domain/media.ts";
import {validate,source} from "../src/domain/model.ts";
test("local media pairs by stem and roundtrips without file contents", async()=>{
  const rows=await localVersions([new File(["aa"],"a.wav"),new File(["bb"],"b.mp4"),
    new File(["[00:01.20]test"],"A.lrc")]);
  const songs=withMedia([],rows.map(r=>r.version),"group","test");
  assert.equal(songs.length,1);
  assert.equal(songs[0].versions[0].lines[0].a,1200);
  assert.equal(source(songs[0].versions[1].key),"本地视频");
  assert.deepEqual(validate(JSON.parse(JSON.stringify({version:1,songs}))),songs);
  songs[0].versions[1].url="https://example.com/";
  assert.throws(()=>validate({version:1,songs}));
});
test("timed subtitle formats support translations and commas",()=>{
  const [a]=subtitles("a.srt","1\n00:00:01,005 --> 00:00:03,123\n<b>A</b>\nB");
  assert.deepEqual([a.a,a.b,a.jp,a.zh],[1005,3123,"A","B"]);
  const [b]=subtitles("b.ass","Dialogue: 0,0:00:01.50,0:00:02.22,Default,,0,0,0,,{\\i1}A,B\\NC");
  assert.deepEqual([b.a,b.b,b.jp,b.zh],[1500,2220,"A,B","C"]);
});
test("ambiguous caption pairs cannot silently overwrite each other",async()=>{
  await assert.rejects(localVersions(["A.wav","a.lrc","a.srt"].map(n=>new File(["1"],n))),/多个同名/);
});
