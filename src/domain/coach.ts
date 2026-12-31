import { isRating } from "./model.ts";
import { localDay, type DailyPlan } from "./daily.ts";
import type { LineRef } from "./types.ts";
import type { comparePitch, pitchStats, vocalProfile } from "./pitch.ts";

export function coachPlan(plan: DailyPlan, lines: LineRef[], day: number, minutes: number) {
  const songs = new Set(lines.map(row => row.s));
  let rated = 0, stuck = 0, smooth = 0;
  for (const song of songs) for (const e of song.history) {
    const age = day - localDay(e.date);
    if (!isRating(e) || age < 0 || age >= 7) continue;
    rated++;
    if (e.title === "还会卡") stuck++;
    if (e.title === "已唱顺") smooth++;
  }
  const choices: {name:string; plan:DailyPlan; tip:string}[] = [];
  function offer(name:string, items:DailyPlan["preview"], tip:string) {
    if (!items.length) return;
    const selected = new Set(items.map(c=>c.source));
    choices.push({name, tip, plan:{
      ...plan, preview:items, seconds:items.reduce((sum,item)=>sum+item.seconds,0),
      words:plan.words.filter(row=>selected.has(row)),
      sentences:plan.sentences.filter(row=>selected.has(row)),
    }});
  }
  const hard = plan.preview.filter(c=>!("term" in c.source) && c.source.l.grade === "还会卡");
  offer("难句拆练",hard,"先听句首，再慢速跟唱。最后连唱整句，按实际表现自评。");
  if (plan.words.length && plan.sentences.length)
    offer("综合复习",plan.preview,"先回忆词义，再跟唱。给不顺的句子留一次慢速重试。");
  offer("生词回忆",plan.preview.filter(c=>"term" in c.source),"先遮住释义回想读音，再核对词义并读一遍。");
  if (plan.sentences.length > hard.length)
    offer("整句复唱",plan.preview.filter(c=>!("term" in c.source)),"听一遍节奏，再跟唱整句，留意句尾有没有抢拍。");
  if (!choices.length) {
    const row = lines.find(({l,v}) => l.jp.trim() && l.b > Math.max(l.a,v.lyricLeadMs ?? 0));
    if (row) {
      const seconds = Math.ceil((row.l.b-row.l.a)/1000)+5;
      choices.push({name:"单句热身",tip:"今天没有到期项目。任选轻松的速度，先听后唱一遍。",plan:{
        ...plan, words:[], sentences:[row], seconds,
        preview:[{source:row,seconds,priority:0,reason:"自选热身"}],
      }});
    }
  }
  const summary = "近7天自评"+rated+"次，其中还会卡"+stuck+"次、已唱顺"+smooth+"次。今天已复习"+plan.reviewed+
    "项。本轮预算"+minutes+"分钟，含生词"+plan.words.length+"处、歌词"+plan.sentences.length+"句，其中难句"+hard.length+"句。";
  const question = summary+"可选方案："+choices.map((c,i)=>(i+1)+"."+c.name+"("+c.plan.preview.length+"项)").join("、")+
    "。请作为日语练歌教练，第一行只写一个推荐方案的数字编号。随后用中文简要解释依据，给出预算内的练习步骤、次数和自检方法。只依据摘要，不推测未提供的表现。";
  return {choices,summary,question};
}

export function voiceBrief(stats:ReturnType<typeof pitchStats>, profile:ReturnType<typeof vocalProfile>,
  comparison:ReturnType<typeof comparePitch>|undefined, historical:boolean) {
  const sec = (ms:number)=>(ms/1000).toFixed(2)+"秒";
  const d = comparison?.distribution;
  const summary = "可辨人声"+sec(stats.voiced)+"，最长平稳段"+sec(stats.longest)+"。"+
    (profile ? "本段常用音域"+profile.low.label+"到"+profile.high.label+"。" : "高可信音高不足0.4秒。")+
    (d ? "相对"+(historical?"同段历史录音":"本地参考人声")+"，平均绝对偏差"+d.meanAbsolute+
      "音分，偏高"+sec(d.high)+"，偏低"+sec(d.low)+"，相差不足50音分"+sec(d.near)+"，超过600音分"+sec(d.far)+"。" : "无可靠参考对照。");
  const issue = comparison?.issues[0];
  const tip = !profile ? "先检查输入电平，用耳机录一段清晰的单人声音。" :
    !d ? "回听低端与高端，再选对齐的清唱进行比较。" :
    issue ? "先回听最长的持续偏差片段，相对参考" + (issue.mean>0?"偏高":"偏低") + Math.abs(issue.mean)+"音分。核对两轨起声位置，再慢速复唱。" :
    "没有发现持续的明显偏差。回听句尾，再完整唱一遍。";
  return {summary,tip,question:summary+"请根据这段录音统计给出两步复练方法和一个自检标准。不要假装听过录音，不推断音色、发音或生理能力。无可靠参考时不判断音准，历史录音不是标准答案。"};
}
