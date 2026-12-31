import test from "node:test";
import assert from "node:assert/strict";
import { coachPlan, voiceBrief } from "../src/domain/coach.ts";
import { dailyPlan, localDay } from "../src/domain/daily.ts";
import { libraryIndex } from "../src/domain/library.ts";
import { sample } from "../src/domain/model.ts";
import { comparePitch, pitchStats, vocalProfile } from "../src/domain/pitch.ts";

test("教练按同一首歌统计近七天自评，发送摘要不包含曲库文本",()=>{
  const now=Date.now(),day=localDay(now);
  const song=sample(),v=song.versions[0];
  song.name="private-title";
  v.lines[0].grade="还会卡";
  v.lines[0].date=now-3*86400000;
  v.lines[0].jp="private-lyric";
  v.lines[1].terms=[{surface:"private-word",learned:false}];
  song.history=[1,8].map(n=>({title:"还会卡",key:v.key,line:v.lines[0].id,date:now-n*86400000,note:"private-note",ref:""}));
  const lines=libraryIndex([song]).lines;
  const result=coachPlan(dailyPlan(lines,5,day),lines,day,5);
  assert.match(result.summary,/近7天自评1次/);
  assert.doesNotMatch(result.question,/private/);
  assert.ok(result.question.length<=600);
  const [hard,mixed,words]=result.choices;
  assert.equal(hard.plan.sentences.length,1);
  assert.equal(hard.plan.words.length,0);
  assert.equal(mixed.plan.preview.length,2);
  assert.equal(words.plan.sentences.length,0);
  assert.equal(words.plan.words.length,1);
});
test("无到期内容时只推荐有明确时间的热身句，不修改计划",()=>{
  const day=localDay(Date.now()),lines=libraryIndex([sample()]).lines;
  const plan=dailyPlan(lines,5,day);
  assert.equal(coachPlan(plan,lines,day,5).choices[0].name,"单句热身");
  assert.equal(plan.preview.length,0);
  assert.equal(coachPlan(plan,[],day,5).choices.length,0);
});
test("录音教练对不可靠的参考不判断偏高偏低",()=>{
  const track=hz=>({hz:new Float32Array(35).fill(hz),confidence:new Float32Array(35).fill(0.98)});
  const mine=track(440);
  const brief=ref=>voiceBrief(pitchStats(mine),vocalProfile(mine),comparePitch(mine,track(ref)),true);
  assert.match(brief(220).summary,/无可靠参考/);
  assert.doesNotMatch(brief(220).tip,/偏高|偏低/);
  assert.match(brief(410).tip,/偏高/);
  assert.match(brief(410).summary,/历史录音/);
  mine.confidence.fill(0.4);
  assert.match(brief(410).tip,/输入电平/);
});
