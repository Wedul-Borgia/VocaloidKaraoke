import test from "node:test";
import assert from "node:assert/strict";
import { sample } from "../src/domain/model.ts";
import {
  changesSince,
  LibraryConflict,
  LibraryWriter,
} from "../src/domain/repository.ts";
function fixture() {
  const a = sample(),
    b = sample();
  b.id = "b";
  Object.assign(b.versions[0], {
    key: "yt:abcdefghijk",
    url: "https://youtu.be/abcdefghijk",
  });
  return {
    songs: [a, b],
    revisions: new Map([
      ["demo", 4],
      ["b", 1],
    ]),
  };
}
test("仅播放时不写歌，改词时只写所属歌曲，显式覆盖重置进度", () => {
  const snapshot = fixture(),
    [a, b] = snapshot.songs;
  const updated = {
    ...a,
    versions: [{ ...a.versions[0], pos: 3000, visited: 102 }],
  };
  const first = changesSince(snapshot, [updated, b], new Set());
  assert.deepEqual(first, {
    songs: [],
    progress: [{ key: "demo", songId: "demo", pos: 3000, visited: 102 }],
  });
  const edited = { ...b, versions: [{ ...b.versions[0], lines: [] }] };
  assert.deepEqual(changesSince(snapshot, [a, edited], new Set()), {
    songs: [{ song: edited, expected: 1, resetProgress: false }],
    progress: [],
  });
  const reset = changesSince(snapshot, [b, a], new Set(["b"]));
  assert.deepEqual(reset.order, {
    before: ["demo", "b"],
    after: ["b", "demo"],
  });
  assert.equal(reset.songs[0].resetProgress, true);
  assert.equal(reset.progress[0].key, b.versions[0].key);
  assert.throws(() => changesSince(snapshot, [a, a], new Set()));
});
test("连续写入串行执行，合并等待中的更新并沿用提交后的版本", async () => {
  const snapshot = fixture(),
    [a, b] = snapshot.songs;
  const commits = [],
    gate = Promise.withResolvers();
  const writer = new LibraryWriter(
    snapshot,
    {
      async commit(batch) {
        commits.push(batch);
        if (commits.length === 1) await gate.promise;
      },
    },
    () => {},
  );
  const saves = [
    writer.save([{ ...a, name: "1" }, b]),
    writer.save([{ ...a, name: "2" }, b]),
    writer.save([{ ...a, name: "3" }, b]),
  ];
  assert.equal(commits.length, 1);
  gate.resolve();
  assert.deepEqual(await Promise.all(saves), [true, true, true]);
  assert.deepEqual(
    commits.map((c) => [c.songs[0].expected, c.songs[0].song.name]),
    [
      [4, "1"],
      [5, "3"],
    ],
  );
});
test("失败时保留未提交的覆盖和后续更改，重试使用原版本并一次提交", async () => {
  const snapshot = fixture(),
    [a, b] = snapshot.songs;
  const commits = [],
    reports = [];
  const writer = new LibraryWriter(
    snapshot,
    {
      async commit(batch) {
        commits.push(batch);
        if (commits.length === 1) throw Error("quota");
      },
    },
    (issue) => reports.push(issue),
  );
  const one = writer.save([a, b], ["demo"]);
  const two = writer.save([a, { ...b, name: "B" }]);
  assert.deepEqual(await Promise.all([one, two]), [false, false]);
  assert.equal(await writer.save([a, { ...b, name: "C" }]), false);
  assert.equal(await writer.retry(), true);
  assert.deepEqual(reports, ["storage", undefined]);
  assert.equal(commits.length, 2);
  assert.deepEqual(
    commits[1].songs.map((x) => x.expected),
    [4, 1],
  );
  assert.equal(commits[1].songs[1].song.name, "C");
  assert.equal(commits[1].progress[0].key, "demo");
});
test("冲突后禁止自动重试写入旧快照", async () => {
  const snapshot = fixture();
  let count = 0;
  const writer = new LibraryWriter(
    snapshot,
    {
      async commit() {
        count++;
        throw new LibraryConflict();
      },
    },
    (issue) => assert.equal(issue, "conflict"),
  );
  assert.equal(await writer.save(snapshot.songs, ["demo"]), false);
  assert.equal(await writer.retry(), false);
  assert.equal(await writer.save(snapshot.songs, ["b"]), false);
  assert.equal(count, 1);
});
