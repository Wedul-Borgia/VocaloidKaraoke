import type { Token, SavedTerm } from "../types.ts";
export type { Token, SavedTerm } from "../types.ts";
import vocabulary from "./jlpt.json" with { type: "json" };

const posNames: Record<string, string> = {
  名詞: "名词",
  動詞: "动词",
  副詞: "副词",
  形容詞: "形容词",
  助詞: "助词",
  助動詞: "助动词",
  連体詞: "修饰名词的词",
  接続詞: "连接词",
  感動詞: "感叹词",
  接頭詞: "前缀",
  記号: "符号",
};
const forms: Record<string, string> = {
  基本形: "词典里能查到的基本形式",
  連用形: "连用形，常接其他词或连接下一个动作",
  未然形: "未然形，后面常接表示否定等含义的词",
  未然ウ接続: "后面加「う」，可以表达打算或邀请",
  連用タ接続: "这个形式常接「た」「て」等",
  仮定形: "假定形，常和「ば」一起表示条件",
};
const particles: Record<string, string> = {
  は: "读作「わ」，提出这句话要谈的话题。",
  へ: "读作「え」，常表示动作的方向。",
  を: "读作「お」，常标记动作涉及的对象，也可表示经过的地点。",
  が: "常标出谁在做动作，或什么处于某种状态。也可能连接转折。",
  の: "放在两个名词之间，用前一个名词说明后一个。",
  に: "常提示时间、到达地点或动作的对象。",
  で: "常说明做事的地点、方式或工具。",
  と: "可以表示「和」，也可以引出说话或思考的内容。",
  も: "常表示「也」。",
  て: "连接动作或引出后续表达，结合下一部分理解。",
  から: "提示起点或原因。",
  まで: "提示终点，常译为「到……为止」。",
  より: "常用于比较，表示「比……」。",
  か: "放在句尾常表示提问。",
  ね: "常用于寻求共鸣或确认。",
  よ: "常带有提醒或告知的语气。",
  だけ: "表示范围受限，常译为「只有」。",
  けど: "常表示转折，也可以让句尾更委婉。",
  ながら: "常表示两个动作同时进行。",
  のに: "常表示结果和预想相反，也可表示目的。",
  でも: "即使……也，或举例表示「……之类」。",
  さえ: "连……都，甚至。",
  ほど: "表示程度，达到……的程度。",
  ばかり: "净是，光是。接在过去式后可表示刚刚。",
  って: "口语中常用来引用原话或提出话题。",
  なんて: "举例或强调，常带有意外、轻视等语气。",
  くらい: "表示大致的数量或程度。",
  など: "列举事物，表示「……等等」。",
  ば: "表示条件，常译为「如果……就」。",
  し: "列举理由或并列的情况。",
  な: "句末可表示感叹，接动词原形时也可表示禁止。",
  しか: "和否定搭配，表示「只有」。",
};
const gloss: Record<string, string> = {
  紅: "深红色，绯红色",
  紅い: "鲜红的，深红的",
  舞う: "飞舞，飘舞",
  誇る: "自豪，夸耀",
  散らす: "使散落，驱散",
  込む: "挤满，作复合动词后项时常表示向内或深入",
  仮初: "一时的，短暂的，临时的",
  仮初め: "一时的，短暂的，临时的",
  かりそめ: "一时的，短暂的，临时的",
  灯り: "灯光，光亮",
  明り: "光亮，灯光",
  あかり: "光亮，灯光",
  儚い: "短暂易逝的，虚幻的",
  儚さ: "短暂，虚幻无常",
  眩しい: "耀眼的，令人目眩的",
  瞬く: "闪烁，眨眼",
  瞬き: "眨眼，闪烁",
  煌めく: "闪耀，闪闪发光",
  煌めき: "闪光，光辉",
  零れる: "洒落，溢出，流露",
  零す: "洒出，落下，流露",
  溢れる: "溢出，充满",
  滲む: "渗出，模糊，隐约流露",
  揺らぐ: "摇曳，动摇",
  揺らめく: "摇曳，摇晃",
  囁く: "低语，耳语",
  呟く: "喃喃自语",
  彷徨う: "徘徊，漂泊",
  紡ぐ: "纺线，编织，串起话语",
  繋ぐ: "连接，牵起，维系",
  繋がる: "相连，有联系",
  抱き締める: "紧紧拥抱",
  想い: "思念，心意",
  想う: "思念，想起",
  翼: "翅膀，羽翼",
  羽ばたく: "振翅飞翔",
  黄昏: "黄昏，暮色",
  星空: "星空",
  夜空: "夜空",
  夜明け: "黎明，破晓",
  木漏れ日: "透过树叶缝隙的阳光",
  面影: "记忆中的模样，往昔的影子",
  温もり: "温暖，暖意",
  切ない: "心酸的，难过的",
  愛しい: "心爱的，惹人怜爱的",
  遥か: "遥远，远远地",
  永遠: "永远，永恒",
  刹那: "一刹那，瞬间",
  駅: "车站",
  時計: "钟表",
  鳴る: "响，发出声音",
  夕焼け: "晚霞",
  追いかける: "追赶，追逐",
  次: "下一个，接下来",
  街: "街道，城镇",
  行く: "去，前往",
  来る: "来",
  帰る: "回去，回家",
  いる: "在，有（人或动物）",
  ある: "有，存在",
  する: "做",
  なる: "变成，成为",
  できる: "能做到",
  しまう: "收起。接在て形后可表示做完或遗憾",
  約束: "约定，诺言",
  契り: "誓约，缘分",
  契る: "立誓，约定",
  初夏: "初夏",
  風: "风",
  包む: "包裹，笼罩",
  つつむ: "包裹，笼罩",
  嘘: "谎言",
  寄り添う: "依偎，靠在一起",
  二人: "两个人",
  忘れる: "忘记",
  覚える: "记住，学会",
  思い出す: "想起，回忆起",
  思い出せる: "能想起来",
  思い出: "回忆",
  私: "我",
  僕: "我",
  俺: "我（较随意）",
  君: "你",
  あなた: "你",
  彼: "他",
  彼女: "她，女朋友",
  誰: "谁",
  何: "什么",
  この: "这个……",
  その: "那个……",
  あの: "那个……",
  どの: "哪个……",
  これ: "这个",
  それ: "那个",
  ここ: "这里",
  そこ: "那里",
  どこ: "哪里",
  いつ: "什么时候",
  どうして: "为什么",
  日: "日子，太阳",
  空: "天空",
  青い: "蓝色的，青色的",
  茜色: "红霞般的深红色",
  雲: "云",
  雨: "雨",
  雪: "雪",
  花: "花",
  桜: "樱花",
  星: "星星",
  月: "月亮，月份",
  太陽: "太阳",
  光: "光",
  影: "影子",
  海: "海",
  水: "水",
  春: "春天",
  夏: "夏天",
  秋: "秋天",
  冬: "冬天",
  世界: "世界",
  道: "路",
  場所: "地方",
  夜: "夜晚",
  朝: "早晨",
  昨日: "昨天",
  今日: "今天",
  明日: "明天",
  今: "现在",
  時間: "时间",
  時: "时候",
  未来: "未来",
  過去: "过去",
  最後: "最后",
  最初: "最初",
  心: "心，内心",
  夢: "梦，梦想",
  声: "声音，嗓音",
  歌: "歌",
  音: "声音",
  言葉: "话语，词语",
  名前: "名字",
  手: "手",
  目: "眼睛",
  涙: "眼泪",
  愛: "爱",
  恋: "恋情，爱恋",
  好き: "喜欢",
  嫌い: "讨厌",
  幸せ: "幸福",
  笑顔: "笑容",
  笑う: "笑",
  泣く: "哭",
  言う: "说",
  聞く: "听，询问",
  聞こえる: "听得见",
  見る: "看",
  見える: "看得见",
  見つける: "找到",
  見つめる: "凝视",
  会う: "见面",
  待つ: "等待",
  歩く: "走路",
  走る: "奔跑",
  飛ぶ: "飞，跳",
  止まる: "停下来",
  生きる: "活着",
  歌う: "唱歌",
  願う: "希望，祈愿",
  知る: "知道",
  分かる: "明白",
  思う: "想，认为",
  信じる: "相信",
  消える: "消失",
  変わる: "改变",
  続く: "继续",
  終わる: "结束",
  始まる: "开始",
  届く: "到达，传到",
  伝える: "传达",
  守る: "守护，遵守",
  抱きしめる: "紧紧拥抱",
  離れる: "离开",
  探す: "寻找",
  戻る: "返回",
  優しい: "温柔的",
  悲しい: "悲伤的",
  楽しい: "开心的",
  寂しい: "寂寞的",
  嬉しい: "高兴的",
  美しい: "美丽的",
  遠い: "遥远的",
  白い: "白色的",
  赤い: "红色的",
  痛い: "疼的",
  強い: "强的",
  弱い: "弱的",
  小さい: "小的",
  大きい: "大的",
  ずっと: "一直",
  きっと: "一定，想必",
  もっと: "更加",
  まだ: "还，尚未",
  もう: "已经，再",
  また: "又，再",
  いつも: "总是",
  いつか: "总有一天",
  そっと: "轻轻地",
  ただ: "只是",
  だから: "所以",
  でも: "但是",
  ない: "否定，表示不或没有",
  た: "表示过去或动作已完成",
  たい: "表示想做某事",
  ます: "使表达更礼貌",
  です: "礼貌的句尾表达",
  う: "可以表示意愿或邀请",
  だ: "表示判断，或接在动词后表示过去",
};
// Only combine attested verb pairs. The first stem is invariant, while the
// second verb carries the conjugation and any user-supplied reading.
const compounds = new Map<
  string,
  { stem: string; kana: string; first: string; last: string; meaning: string }
>();
for (const [stem, kana, first, last, meaning] of [
  ["燃え", "もえ", "燃える", "広がる", "火势蔓延，延烧开来"],
  ["燃え", "もえ", "燃える", "上がる", "燃烧起来，情绪高涨"],
  ["燃え", "もえ", "燃える", "尽きる", "燃尽，耗尽"],
  ["舞い", "まい", "舞う", "散る", "飞舞着飘落"],
  ["舞い", "まい", "舞う", "上がる", "飞舞而起，兴奋不已"],
  ["舞い", "まい", "舞う", "落ちる", "飘落，飞舞着落下"],
  ["咲き", "さき", "咲く", "誇る", "盛开，争妍"],
  ["咲き", "さき", "咲く", "乱れる", "繁花盛开"],
  ["響き", "ひびき", "響く", "渡る", "响彻，回荡四周"],
  ["駆け", "かけ", "駆ける", "抜ける", "飞奔而过"],
  ["駆け", "かけ", "駆ける", "出す", "跑起来，冲出去"],
  ["走り", "はしり", "走る", "出す", "开始奔跑"],
  ["走り", "はしり", "走る", "抜ける", "跑过，跑完全程"],
  ["泣き", "なき", "泣く", "出す", "哭起来"],
  ["降り", "ふり", "降る", "続く", "雨雪下个不停"],
  ["降り", "ふり", "降る", "注ぐ", "倾泻而下，洒落"],
  ["降り", "ふり", "降る", "積もる", "雪不断落下堆积"],
  ["溢れ", "あふれ", "溢れる", "出す", "溢出，涌出"],
  ["零れ", "こぼれ", "零れる", "落ちる", "洒落，滴落"],
  ["流れ", "ながれ", "流れる", "落ちる", "流淌而下"],
  ["流れ", "ながれ", "流れる", "込む", "流入，涌入"],
  ["吹き", "ふき", "吹く", "抜ける", "风吹过，穿过"],
  ["見", "み", "見る", "上げる", "抬头看，仰望"],
  ["見", "み", "見る", "失う", "看丢，迷失"],
  ["追い", "おい", "追う", "かける", "追赶，追逐"],
  ["追い", "おい", "追う", "越す", "赶超，超过"],
  ["抱き", "だき", "抱く", "しめる", "紧紧拥抱"],
  ["抱き", "だき", "抱く", "締める", "紧紧拥抱"],
  ["飛び", "とび", "飛ぶ", "込む", "跳入，冲进"],
  ["飛び", "とび", "飛ぶ", "出す", "突然飞出，冲出"],
  ["立ち", "たち", "立つ", "上がる", "站起来，振作起来"],
  ["立ち", "たち", "立つ", "止まる", "停下脚步"],
  ["思い", "おもい", "思う", "出す", "想起，回忆起"],
  ["歌い", "うたい", "歌う", "続ける", "一直唱下去"],
  ["叫び", "さけび", "叫ぶ", "続ける", "不停地呼喊"],
  ["歩き", "あるき", "歩く", "続ける", "继续走下去"],
])
  compounds.set(stem + last, { stem, kana, first, last, meaning });

export function verbParts(t: Token): Token[] | undefined {
  const pair = compounds.get(t[2]);
  if (t[3] !== "動詞" || !pair || !t[0].startsWith(pair.stem)) return;
  const reading = describe(t).reading;
  if (!reading.startsWith(pair.kana) || reading.length === pair.kana.length)
    return;
  return [
    [pair.stem, pair.kana, pair.first, "動詞", "連用形", ""],
    [
      t[0].slice(pair.stem.length),
      reading.slice(pair.kana.length),
      pair.last,
      "動詞",
      t[4],
      t[5],
    ],
  ];
}

// Keep different readings of the same spelling separate. Never use the
// pronunciation of an unrelated kanji spelling as a dictionary key.
const entries = new Map<string, string[][]>();
const kanaWords = new Map<string, string | null>();
for (const [word, reading, meaning] of vocabulary) {
  const senses = entries.get(word) ?? [];
  senses.push([reading, meaning]);
  entries.set(word, senses);
  if (/^[ぁ-んー]+$/.test(reading) && /[一-龥]/.test(word))
    kanaWords.set(reading, kanaWords.has(reading) ? null : meaning);
}

export function termMeaning(t: SavedTerm): string {
  if (t.bookmarked !== undefined || t.meaning.trim()) return t.meaning;
  const particle = t.pos === "助词";
  const dict = particle ? particles : gloss;
  const key = particle ? t.surface : t.base;
  if (Object.hasOwn(dict, key)) return dict[key];
  if (t.pos === "动词" && compounds.has(key))
    return compounds.get(key)!.meaning;
  if (particle || ["助动词", "符号", "前缀"].includes(t.pos)) return "";
  const senses = entries.get(key);
  if (senses) {
    if (senses.length === 1) return senses[0][1];
    const matches = senses.filter(([r]) =>
      t.surface === key ? r === t.reading : r.startsWith(t.reading),
    );
    return [
      ...new Set((matches.length ? matches : senses).map(([, m]) => m)),
    ].join(" / ");
  }
  return kanaWords.get(key) ?? "";
}

export function describe(token: Token): SavedTerm {
  const [surface, kana, lemma, pos] = token;
  const base = lemma && lemma !== "*" ? lemma : surface;
  const reading =
    pos === "助詞" && ["は", "へ", "を"].includes(surface)
      ? { は: "わ", へ: "え", を: "お" }[surface] || surface
      : kana.replace(/[ァ-ヶ]/g, (c) =>
          String.fromCharCode(c.charCodeAt(0) - 96),
        );
  const t = {
    base,
    surface,
    reading,
    pos: token.detail?.pos || posNames[pos] || pos,
    meaning: "",
    learned: false,
  };
  t.meaning = token.detail?.meaning || termMeaning(t);
  return t;
}
export function studyTokens(tokens: Token[]) {
  const result: Token[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i],
      next = tokens[i + 1];
    if (next?.[3] === "動詞" && (t[3] === "名詞" || t[3] === "動詞")) {
      const base = t[0] + next[2];
      if (compounds.get(base)?.stem === t[0]) {
        result.push([
          t[0] + next[0],
          t[1] + next[1],
          base,
          "動詞",
          next[4],
          next[5],
        ]);
        i++;
        continue;
      }
    }
    if (
      tokens[i - 1]?.[3] === "名詞" &&
      t[0] === "で" &&
      t[3] === "助詞" &&
      next?.[0] === "も" &&
      next[3] === "助詞"
    ) {
      result.push(["でも", t[1] + next[1], "でも", "助詞", "", ""]);
      i++;
    } else result.push(t);
  }
  return result;
}

export function inflection(t: Token) {
  if (t.detail) return t.detail.form;
  const kind = t[5]?.split("・")[0];
  return [
    kind === "五段" ? "五段动词" : kind === "一段" ? "一段动词" : "",
    forms[t[4]] || "",
  ]
    .filter(Boolean)
    .join("，");
}
export function grammar(words: Token[]) {
  const notes = new Map<string, string>();
  for (let i = 0; i < words.length; i++) {
    const [s, , , pos] = words[i],
      next = words[i + 1],
      prev = words[i - 1];
    if (
      pos === "助詞" &&
      Object.hasOwn(particles, s) &&
      !(prev?.[3] === "動詞" && ["て", "で"].includes(s))
    )
      notes.set(s, particles[s]);
    if (pos === "助動詞" && ["たい", "ない", "ます", "た", "です"].includes(s))
      notes.set("～" + s, gloss[s]);
    if (pos === "動詞" && next?.[0] === "う" && next[3] === "助動詞")
      notes.set(
        s + "う",
        "表达意愿或邀请。比如「行こう」可以理解为「一起去吧」。",
      );
    if (pos === "動詞" && ["て", "で"].includes(next?.[0])) {
      const after = words[i + 2]?.[2];
      if (after === "いる")
        notes.set("～ている", "动作正在进行，或动作完成后的状态仍在持续。");
      else if (after === "しまう")
        notes.set("～てしまう", "表示做完，有时带有遗憾或不由自主的语气。");
      else
        notes.set(
          s + next[0],
          "这是动词的て形。试着把它和后面的动作连起来读。",
        );
    }
    if (pos === "動詞" && next?.[0] === "たい")
      notes.set(
        s + "たい",
        "把「" +
          words[i][2] +
          "」变成「" +
          s +
          "」，再接「たい」，表示想做这个动作。",
      );
    if (pos === "動詞" && next?.[0] === "ない")
      notes.set(
        s + "ない",
        "「" + words[i][2] + "」的否定形式，常译为「不……」。",
      );
    if (pos === "動詞" && next?.[2] === "た" && next[3] === "助動詞")
      notes.set(
        s + next[0],
        "「" + words[i][2] + "」的た形，常表示过去或完成。",
      );
    if (s === "の" && prev?.[3] === "名詞" && next?.[3] === "名詞")
      notes.set(
        "の",
        "用「" +
          prev[0] +
          "」修饰「" +
          next[0] +
          "」，可以先按「" +
          prev[0] +
          "的" +
          next[0] +
          "」理解。",
      );
  }
  return [...notes];
}
export function dictionary(base: string) {
  const q = encodeURIComponent(base);
  return [
    ["有道", "https://dict.youdao.com/result?word=" + q + "&lang=ja"],
    ["Jisho", "https://jisho.org/search/" + q],
    ["Weblio", "https://www.weblio.jp/content/" + q],
  ];
}
