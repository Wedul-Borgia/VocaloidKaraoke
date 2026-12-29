import test from "node:test";
import assert from "node:assert/strict";
import {
  dailyPlan,
  localDay,
  reviewTerm,
  dailyTraining,
} from "../src/domain/daily.ts";
import { sample, validate } from "../src/domain/model.ts";
import { libraryIndex } from "../src/domain/library.ts";
const at = (n) => new Date(2026, 2, 7 + n, 23, 55).getTime();
const run = (s, n = 0, minutes = 15) =>
  dailyPlan(libraryIndex([s]).lines, minutes, localDay(at(n)));
const term = {
  base: "駅",
  surface: "駅",
  reading: "えき",
  pos: "名词",
  meaning: "车站",
  learned: false,
};
test("due dates use local dates, ignore same-day retries and expand for sustained mastery", () => {
  const song = sample(),
    line = song.versions[0].lines[0];
  const put = (t) => (line.terms = [t]);
  put(reviewTerm(term, true, at(0)));
  assert.equal(run(song, 2).due, 0);
  assert.equal(run(song, 3).due, 1);
  put(reviewTerm(line.terms[0], true, at(3)));
  put(reviewTerm(line.terms[0], true, at(3) + 1000));
  assert.equal(line.terms[0].review.streak, 2);
  assert.equal(run(song, 9).due, 0);
  assert.equal(run(song, 10).due, 1);
  put(reviewTerm(line.terms[0], false, at(10)));
  assert.equal(line.terms[0].learned, false);
  assert.equal(run(song, 10).reviewed, 1);
  assert.equal(run(song, 11).due, 1);
  assert.equal(
    localDay(new Date(2026, 2, 8, 0, 1).getTime()),
    localDay(at(0)) + 1,
  );
});
test("old backups need no migration, each occurrence is independent, invalid schedule metadata is rejected", () => {
  const s = sample(),
    v = s.versions[0];
  v.lines[0].terms = [
    { ...term, learned: true },
    { ...term, bookmarked: false },
  ];
  v.lines[1].terms = [term];
  const data = { version: 1, songs: [s] };
  validate(data);
  assert.equal(run(s).words.length, 2);
  v.lines[0].terms[0] = reviewTerm(term, true, at(0));
  assert.equal(run(s).words[0].l.id, v.lines[1].id);
  validate(JSON.parse(JSON.stringify(data)));
  v.lines[0].terms[0].review.at = "tomorrow";
  assert.throws(() => validate(data));
});
test("lyrics use current grade, distinct history dates and valid windows only", () => {
  const s = sample(),
    v = s.versions[0];
  v.lines.forEach((l, i) =>
    Object.assign(l, { grade: ["还会卡", "能跟唱", "已唱顺"][i], date: at(0) }),
  );
  assert.equal(run(s).due, 0);
  assert.equal(run(s, 1).due, 1);
  assert.equal(run(s, 3).due, 2);
  assert.equal(run(s, 7).due, 3);
  const entry = {
    key: v.key,
    line: v.lines[2].id,
    title: "已唱顺",
    note: "",
    ref: "",
    date: at(-1),
  };
  s.history = [entry, { ...entry, date: at(-1) - 1 }];
  assert.equal(run(s, 13).due, 2);
  assert.equal(run(s, 14).due, 3);
  s.history.push({ ...entry, date: at(-3) });
  assert.equal(run(s, 29).due, 2);
  assert.equal(run(s, 30).due, 3);
  v.lines[2].b = 0;
  v.lines[0].grade = "";
  assert.equal(run(s, 30).due, 1);
});
test("a short plan keeps both activities, prioritizes repeated misses, respects the budget and never mutates the library", () => {
  const s = sample(),
    v = s.versions[0];
  v.lines[0].terms = Array.from({ length: 40 }, (_, i) => ({
    ...term,
    base: String(i),
  }));
  v.lines[0].terms[35] = reviewTerm(term, false, at(-2));
  v.lines.forEach((l, i) =>
    Object.assign(l, { grade: "还会卡", date: at(-1) }),
  );
  s.history = [
    {
      key: v.key,
      line: v.lines[2].id,
      title: "还会卡",
      date: at(-3),
      note: "",
      ref: "",
    },
  ];
  const copy = structuredClone(s);
  const plan = run(s, 0, 5);
  assert.equal(plan.seconds, 300);
  assert.equal(plan.words[0].term.base, "駅");
  assert(plan.words.length > 0 && plan.sentences.length > 0);
  assert.equal(plan.preview.filter((x) => x.reason === "反复卡顿").length, 1);
  assert.equal(run(s, 0, 30).preview.length, 43);
  assert.deepEqual(
    dailyTraining(plan).items.map((x) => x.id),
    v.lines.map((l) => l.id),
  );
  assert.deepEqual(s, copy);
});
