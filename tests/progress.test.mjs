import assert from "node:assert/strict";
import test from "node:test";
import { protectedLine, replaceLyrics } from "../src/domain/lyrics/enhanced.ts";
import { sample, validate } from "../src/domain/model.ts";
import {
  songProgress,
  practiceWeek,
  practiceDelta,
} from "../src/domain/progress.ts";
import { changesSince } from "../src/domain/repository.ts";
import { localDay } from "../src/domain/daily.ts";

test("mastery uses explicit confirmations, independent versions, unique words and no blank notes", () => {
  const s = sample(),
    v = s.versions[0],
    [a, b, c] = v.lines;
  const term = {
    base: "駅",
    pos: "名词",
    surface: "駅",
    meaning: "车站",
    reading: "えき",
    learned: true,
  };
  Object.assign(a, {
    grade: "已唱顺",
    date: 12,
    understood: true,
    memorized: true,
    terms: [term],
  });
  Object.assign(b, {
    grade: "能跟唱",
    date: 14,
    terms: [
      { ...term, learned: false },
      { ...term, base: "時計" },
      { ...term, base: "花", bookmarked: false },
    ],
  });
  Object.assign(c, { jp: "", grade: "还会卡" });
  const entry = {
    key: v.key,
    line: a.id,
    title: "还会卡",
    date: 10,
    ref: "",
    note: a.jp,
  };
  s.history = [
    entry,
    { ...entry, date: 11 },
    { ...entry, key: "other" },
    { ...entry, ref: "note" },
    { ...entry, line: c.id },
  ];
  const stats = songProgress(s, v);
  assert.deepEqual(stats.counts, [0, 0, 1, 1]);
  assert.equal(stats.mastery, 67);
  assert.equal(stats.difficult[0].misses, 2);
  assert.equal(stats.history.length, 4);
  assert.equal(stats.words, 2);
  assert.equal(stats.known, 1);
  a.grade = "";
  assert.equal(songProgress(s, v).difficult.length, 0);
  assert.equal(songProgress(s, { ...v, lines: [] }).mastery, 0);
});
test("Monday to Sunday activity totals and prior week never mix at midnight", () => {
  const mon = new Date(2026, 11, 28).getTime(),
    day = localDay(mon);
  const v = sample().versions[0];
  v.practiceMs = { [day - 1]: 3000, [day]: 1000, [day + 6]: 2500 };
  const history = [
    { date: mon - 1, title: "还会卡" },
    { date: mon, title: "已唱顺" },
  ];
  const now = practiceWeek(v, history, day + 6),
    prior = practiceWeek(v, history, day, 1);
  assert.equal(now.start, day);
  assert.equal(now.total, 3500);
  assert.equal(now.smooth, 1);
  assert.equal(now.ratings, 1);
  assert.equal(practiceWeek(v, history, day, 1, day - 7).total, 0);
  assert.equal(prior.total, 3000);
  assert.equal(prior.ratings, 1);
});
test("timing uses wall time only while media advances and excludes stalls and jumps", () => {
  assert.equal(practiceDelta(250, 125), 250);
  assert.equal(practiceDelta(250, 500), 250);
  for (const [ms, jump] of [
    [250, 0],
    [250, -500],
    [250, 3000],
    [5000, 5000],
  ])
    assert.equal(practiceDelta(ms, jump), 0);
});
test("reimport protects learning marks and reports unmatched work", () => {
  const original = {
    ...sample().versions[0].lines[0],
    kana: "",
    zh: "",
    memorized: true,
    understood: true,
  };
  assert(protectedLine(original));
  assert.equal(replaceLyrics([original], []).lost, 1);
  const draft = {
    ...original,
    id: "new",
    memorized: undefined,
    understood: undefined,
  };
  const [kept] = replaceLyrics([original], [draft]).merged;
  assert(kept.memorized && kept.understood);
});
test("timing-only updates leave lyrics untouched and optional progress fields validate", () => {
  const s = sample(),
    v = s.versions[0];
  const updated = { ...s, versions: [{ ...v, practiceMs: { 20810: 32000 } }] };
  const diff = changesSince(
    { songs: [s], revisions: new Map() },
    [updated],
    new Set(),
  );
  assert.equal(diff.songs.length, 0);
  assert.equal(diff.progress[0].practiceMs[20810], 32000);
  const backup = { version: 1, songs: [updated] };
  validate(backup);
  updated.versions[0].practiceMs[20810] = -1;
  assert.throws(() => validate(backup));
  delete updated.versions[0].practiceMs;
  v.lines[0].memorized = "true";
  assert.throws(() => validate(backup));
});
