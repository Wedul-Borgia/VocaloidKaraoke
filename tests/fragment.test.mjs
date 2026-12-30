import test from "node:test";
import assert from "node:assert/strict";
import { empty } from "../src/domain/model.ts";
import { fragmentTrack, fragmentRange, nudge } from "../src/domain/fragment.ts";

test("reverse drag uses graphemes, UTF-16 cue positions and lead once", () => {
  const line = {
    ...empty(1000),
    b: 5100,
    jp: "あ🌸いえ",
    cues: [
      [1, 400],
      [4, 3100],
    ],
  };
  const track = fragmentTrack([line], line, [], 300, 8000);
  assert.deepEqual(track.chars, ["あ", "🌸", "い", "え"]);
  assert.deepEqual(fragmentRange(track, { from: 2, to: 1 }), {
    a: 1100,
    b: 3800,
    estimated: false,
  });
  assert.equal(fragmentRange(track, { from: 2, to: 2 }).estimated, true);
  assert.deepEqual(track.whole, { a: 700, b: 4800 });
});
test("clip edges stay inside media and respect the next line and negative lead", () => {
  const line = { ...empty(100), jp: "あいう" };
  const t = fragmentTrack(
    [line, { ...empty(900), jp: "い" }],
    line,
    [],
    -200,
    2000,
  );
  assert.equal(t.whole.b, 1100);
  assert.equal(t.times[0], 300);
  assert.ok(t.times.every((ms) => ms <= 1100));
  assert.equal(fragmentTrack([line], line, [], 0, 0), undefined);
  assert.equal(fragmentTrack([line], line, [], 200, 50).whole.a, 0);
});
test("temporary timing changes stay ordered and within the line", () => {
  const whole = { a: 100, b: 1000 },
    clip = { a: 150, b: 250 };
  assert.equal(nudge(clip, "a", 50, whole), clip);
  assert.equal(nudge(clip, "a", -100, whole).a, 100);
  assert.equal(nudge(clip, "b", 900, whole).b, 1000);
  assert.equal(clip.a, 150);
});
