import test from "node:test";
import assert from "node:assert/strict";
import {blank,matchesAnswer,otherExamples,vocabularyStats} from "../src/domain/japanese.ts";
import {trainingHint} from "../src/domain/training.ts";
test("听写允许假名、全角和标点差异，保留长音和促音",()=>{
  assert.ok(matchesAnswer("ｴｷ ！","駅","えき"));
  assert.ok(matchesAnswer("ＡＢＣ。","abc"));
  assert.ok(!matchesAnswer("コヒ","コーヒー"));
  assert.ok(!matchesAnswer("きて","きって"));
  assert.ok(!matchesAnswer("！","！"));
  assert.ok(trainingHint("dictation",1).hidden);
});
test("填空不泄漏注音或译文，保留时间轴字符偏移",()=>{
  const text="駅の時計が鳴る",gap=blank(text);
  assert.equal(gap.prompt.length,text.length);
  assert.equal(gap.prompt.replace(/＿+/,gap.answer),text);
  assert.equal(blank("…"),undefined);
  const hint=trainingHint("fill",1);
  assert.ok(hint.masked&&!hint.zh&&!hint.kana);
});
test("跨歌曲按歌曲去重，收藏词要全部出处掌握才计入",()=>{
  const term={base:"駅",surface:"駅",pos:"名词",learned:true};
  const row=(id,t)=>({s:{id},l:{jp:"駅へ",terms:t?[t]:[]}});
  const a=row("a",term), b=row("b",{...term,learned:false});
  const lines=[a,a,b,row("c",{...term,bookmarked:false}),row("c")];
  assert.deepEqual(vocabularyStats(lines),{total:1,known:0,shared:1});
  assert.deepEqual(otherExamples(lines,[{...a,term}]).map(x=>x.s.id),["b","c"]);
});
