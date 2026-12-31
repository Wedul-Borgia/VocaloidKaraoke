import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { asset, database } from "../server/services/database.mjs";
import { sample, validate } from "../src/domain/model.ts";
import { changesSince } from "../src/domain/repository.ts";

function setup() {
  const root = mkdtempSync(join(tmpdir(), "uta-db-"));
  const run = (input) => database(root, input, validate);
  const songs = [sample()];
  const changes = changesSince(
    { songs: [], revisions: new Map() },
    songs,
    new Set(),
  );
  const init = { op: "init", changes, models: [], takes: [], media: [] };
  return { root, run, init };
}
test("SQLite first migration is atomic and never overwrites an existing library", () => {
  const { root, run, init } = setup();
  assert.equal(run({ op: "status" }).active, false);
  assert.throws(() =>
    run({
      ...init,
      takes: [{ id: "fail", files: [{ id: randomUUID(), size: 12 }] }],
    }),
  );
  assert.equal(run({ op: "status" }).active, false);
  run(init);
  assert.throws(() => run(init), /conflict/);
  const { day } = run({ op: "backup" });
  assert.ok(existsSync(join(root, "backups", day + ".sqlite")));
  assert.equal(run({ op: "load" }).songs[0].id, "demo");
});
test("SQLite handles revisions, stale progress, immutable attachments and duplicate recordings", () => {
  const { root, run, init } = setup();
  run(init);
  const { songs, revisions } = run({ op: "load" });
  const changed = [{ ...songs[0], name: "new" }];
  const changes = changesSince(
    { songs, revisions: new Map(revisions) },
    changed,
    new Set(),
  );
  run({ op: "commit", changes });
  assert.throws(() => run({ op: "commit", changes }), /conflict/);
  const progress = (pos, visited) =>
    run({
      op: "commit",
      changes: {
        songs: [],
        progress: [{ key: "demo", songId: "demo", visited, pos }],
      },
    });
  progress(1200, 500);
  progress(20, 400);
  assert.equal(run({ op: "load" }).songs[0].versions[0].pos, 1200);
  const id = randomUUID();
  writeFileSync(asset(root, "recordings", id), "test");
  const item = {
    id: "t",
    value: { id: "t", version: "demo", marks: [] },
    files: [{ id, size: 4 }],
  };
  const put = { op: "put", bucket: "recordings", items: [item], onlyNew: true };
  assert.equal(run(put), 1);
  assert.equal(run(put), 0);
  run({
    op: "patch",
    bucket: "recordings",
    ids: ["t"],
    patch: { title: "title" },
  });
  assert.equal(
    run({ op: "list", bucket: "recordings" })[0].value.title,
    "title",
  );
  assert.equal(readFileSync(asset(root, "recordings", id), "utf8"), "test");
  assert.throws(() => asset(root, "..", id));
  assert.throws(() => asset(root, "media", "../secret"));
});
import { utimesSync, renameSync } from "node:fs";
test("daily cleanup preserves snapshot references, recent uploads and unrelated files", () => {
  const { root, run, init } = setup();
  run(init);
  const id = randomUUID(),
    saved = asset(root, "models", id),
    orphan = asset(root, "models", randomUUID()),
    recent = asset(root, "models", randomUUID()),
    other = join(root, "models", "private.txt");
  for (const path of [saved, orphan, recent, other])
    writeFileSync(path, "test");
  for (const path of [saved, other]) utimesSync(path, 1, 1);
  run({
    op: "put",
    bucket: "models",
    items: [{ id: "model", value: { name: "m" }, files: [{ id, size: 4 }] }],
  });
  const { day } = run({ op: "backup" });
  renameSync(
    join(root, "backups", day + ".sqlite"),
    join(root, "backups", "2000-01-01.sqlite"),
  );
  run({ op: "patch", bucket: "models", ids: ["model"] });
  utimesSync(orphan, 1, 1);
  run({ op: "backup" });
  for (const path of [saved, recent, other]) assert.ok(existsSync(path));
  assert.equal(existsSync(orphan), false);
});

test("history reads only dated snapshots and rejects damaged attachments without changing live data", () => {
  const { root, run, init } = setup();
  run(init);
  const id = randomUUID(),
    path = asset(root, "recordings", id);
  writeFileSync(path, "test");
  run({
    op: "put",
    bucket: "recordings",
    items: [
      {
        id: "take",
        value: { id: "take", version: "demo", marks: [] },
        files: [{ id, size: 4 }],
      },
    ],
  });
  const { day } = run({ op: "backup" });
  run({ op: "patch", bucket: "recordings", ids: ["take"], patch: null });
  writeFileSync(join(root, "backups", "invalid.sqlite"), "test");
  assert.deepEqual(run({ op: "history" }), [day]);
  assert.throws(() => run({ op: "preview", day: "../database" }), /input/);
  const original = run({ op: "load" });
  const preview = run({ op: "preview", day });
  assert.equal(preview.recordings[0].id, "take");
  assert.deepEqual(preview.songs, original.songs);
  writeFileSync(path, "x");
  assert.throws(() => run({ op: "preview", day }), /input/);
  assert.deepEqual(run({ op: "load" }), original);
  assert.deepEqual(run({ op: "list", bucket: "recordings" }), []);
});

test("model recovery rolls back a damaged batch and preserves a concurrent rename", () => {
  const { root, run, init } = setup();
  run(init);
  const bucket = "models";
  const items = ["a", "b"].map((id) => {
    const file = randomUUID();
    writeFileSync(asset(root, bucket, file), "mock");
    return { id, value: { id, name: id }, files: [{ id: file, size: 4 }] };
  });
  run({ op: "put", bucket, items });
  const { day } = run({ op: "backup" });
  run({ op: "patch", bucket, ids: ["a", "b"], patch: null });
  const history = () => run({ op: "modelHistory", day });
  const recover = (...ids) => run({ op: "restoreModels", day, ids });
  assert.ok(history().every((m) => m.available && !m.exists));
  assert.throws(() => recover("a", "unknown"));
  const path = asset(root, bucket, items[1].files[0].id);
  writeFileSync(path, "x");
  assert.equal(history().find((m) => m.id === "b").available, false);
  assert.throws(() => recover("a", "b"));
  assert.deepEqual(run({ op: "list", bucket }), []);
  assert.equal(recover("a"), 1);
  run({ op: "patch", bucket, ids: ["a"], patch: { name: "new" } });
  assert.equal(recover("a"), 0);
  assert.equal(run({ op: "get", bucket, id: "a" }).value.name, "new");
  assert.throws(() => run({ op: "modelHistory", day: "../database" }));
});

test("inspection counts managed files once, identifies missing and mismatched files, and leaves data untouched", () => {
  const { root, run, init } = setup();
  run(init);
  const id = randomUUID(),
    extra = randomUUID();
  const path = asset(root, "models", id);
  writeFileSync(path, "mock");
  writeFileSync(asset(root, "models", extra), "unused");
  writeFileSync(join(root, "models", "private.txt"), "ignored");
  const item = {
    id: "a",
    value: { id: "a", name: "test" },
    files: [{ id, size: 4, name: "test.moc3" }],
  };
  run({
    op: "put",
    bucket: "models",
    items: [item, { ...item, id: "b", value: { id: "b", name: "other" } }],
  });
  run({ op: "backup" });
  const inspect = () => run({ op: "inspect" });
  const result = inspect();
  assert.deepEqual(result.problems, []);
  assert.deepEqual(
    result.groups.find((g) => g.bucket === "models"),
    { bucket: "models", files: 2, size: 10, current: 4, records: 2 },
  );
  assert.ok(
    result.backupBytes > 0 && result.databaseBytes > 0 && result.backups === 1,
  );
  writeFileSync(path, "x");
  assert.equal(inspect().problems.length, 2);
  assert.equal(readFileSync(path, "utf8"), "x");
  renameSync(path, join(root, "models", "moved"));
  assert.deepEqual(
    new Set(inspect().problems.map((p) => p.label)),
    new Set(["test", "other"]),
  );
  assert.equal(inspect().groups.find((g) => g.bucket === "models").current, 0);
  assert.deepEqual(run({ op: "get", bucket: "models", id: "a" }), item);
});

import { createHash } from "node:crypto";
test("deep inspection detects same-size edits, distinguishes legacy files and supports cancellation", async () => {
  const { root, run, init } = setup();
  run(init);
  const bucket = "models";
  const parts = [randomUUID(), randomUUID()].map((id) => ({ id, size: 4 }));
  const path = asset(root, bucket, parts[0].id);
  for (const part of parts) writeFileSync(asset(root, bucket, part.id), "mock");
  parts[0].sha256 = createHash("sha256").update("mock").digest("hex");
  run({
    op: "put",
    bucket,
    items: [
      { id: "test", value: { id: "test", name: "Sample" }, files: parts },
    ],
  });
  const inspect = () => run({ op: "inspect", deep: true });
  const initial = await inspect();
  assert.equal(initial.verified, 1);
  assert.equal(initial.skipped.length, 1);
  writeFileSync(path, "edit");
  assert.deepEqual(run({ op: "inspect" }).problems, []);
  const report = await inspect();
  assert.equal(report.verified, 0);
  assert.equal(report.problems[0].label, "Sample");
  assert.equal(report.problems[0].reason, "内容校验不符");
  assert.equal(report.skipped.length, 1);
  assert.equal(readFileSync(path, "utf8"), "edit");
  await assert.rejects(
    database(
      root,
      { op: "inspect", deep: true },
      validate,
      AbortSignal.abort(),
    ),
    { name: "AbortError" },
  );
  writeFileSync(path, "mock");
  assert.equal((await inspect()).verified, 1);
});

import { fullBackup } from "../server/services/fullBackup.mjs";
import { cpSync } from "node:fs";

async function completeFixture() {
  const { root, run, init } = setup();
  run(init);
  const bucket = "models";
  const fileId = randomUUID();
  const original = asset(root, bucket, fileId);
  writeFileSync(original, "mock");
  const item = {
    id: "m",
    value: { id: "m", name: "old" },
    files: [{ id: fileId, size: 4 }],
  };
  run({ op: "put", bucket, items: [item] });
  const full = (input) => fullBackup(root, input, validate);
  const copy = await full({ op: "fullCreate" });
  const restore = async () =>
    full({
      op: "fullRestore",
      id: copy.id,
      sha256: copy.sha256,
      stamp: (await full({ op: "fullList" })).stamp,
    });
  return { root, run, full, restore, original, copy, bucket, fileId };
}

test("full restore recovers independent bytes, creates an undo copy and rejects stale writes", async () => {
  const { root, run, full, restore, original, copy, bucket, fileId } =
    await completeFixture();
  const before = await full({ op: "fullList" });
  const rename = { op: "patch", bucket, ids: ["m"], patch: { name: "new" } };
  run(rename);
  await assert.rejects(
    full({
      op: "fullRestore",
      stamp: before.stamp,
      id: copy.id,
      sha256: copy.sha256,
    }),
    /conflict/,
  );
  await restore();
  const item = run({ op: "get", bucket, id: "m" });
  assert.equal(item.value.name, "old");
  assert.notEqual(item.files[0].id, fileId);
  assert.equal(
    readFileSync(asset(root, bucket, item.files[0].id), "utf8"),
    "mock",
  );
  assert.ok(existsSync(original));
  assert.throws(() => run(rename), /conflict/);
  const { items, stamp } = await full({ op: "fullList" });
  const undo = items.find((i) => i.safety);
  assert.equal(undo.damaged, 0);
  await full({
    op: "fullRestore",
    epoch: run({ op: "status" }).epoch,
    id: undo.id,
    sha256: undo.sha256,
    stamp,
  });
  assert.equal(run({ op: "get", bucket, id: "m" }).value.name, "new");
});

test("a changed backup fails closed and leaves the current database untouched", async () => {
  const { root, run, full, restore, copy, bucket, fileId } =
    await completeFixture();
  const dir = join(root, "full-backups", copy.id);
  const backup = asset(dir, bucket, fileId);
  writeFileSync(backup, "edit");
  const before = run({ op: "get", bucket, id: "m" });
  await assert.rejects(restore());
  assert.deepEqual(run({ op: "get", bucket, id: "m" }), before);
  writeFileSync(backup, "mock");
  writeFileSync(join(dir, "database.sqlite"), "broken");
  await assert.rejects(restore());
  const { stamp, items } = await full({ op: "fullList" });
  assert.equal(items.length, 1);
  await assert.rejects(full({ op: "fullRestore", id: "../database", stamp }));
  assert.deepEqual(run({ op: "get", bucket, id: "m" }), before);
});

test("a portable backup restores to an empty installation without source assets", async () => {
  const { root, copy, bucket, original } = await completeFixture();
  const target = mkdtempSync(join(tmpdir(), "uta-empty-"));
  cpSync(join(root, "full-backups"), join(target, "full-backups"), {
    recursive: true,
  });
  renameSync(original, join(root, "missing"));
  const full = (input) => fullBackup(target, input, validate);
  const { stamp } = await full({ op: "fullList" });
  await full({ op: "fullRestore", id: copy.id, sha256: copy.sha256, stamp });
  const item = database(target, { op: "get", bucket, id: "m" }, validate);
  assert.equal(
    readFileSync(asset(target, bucket, item.files[0].id), "utf8"),
    "mock",
  );
  assert.equal(database(target, { op: "load" }, validate).songs[0].id, "demo");
});

import {
  backupSettings,
  runDueBackup,
} from "../server/services/backupSchedule.mjs";
const bigDisk = () => ({ bavail: 100, bsize: 2 ** 30 });
const plan = {
  op: "scheduleSet",
  frequency: "daily",
  hour: 3,
  keep: 1,
  reserve: 1,
};
test("automatic copies catch up once, protect manual backups and prune only after success", async () => {
  const { root, full, copy } = await completeFixture();
  const start = new Date(2026, 0, 1, 4).getTime();
  const status = () => backupSettings(root, { op: "scheduleGet" });
  assert.equal(status().frequency, "off");
  assert.equal(await runDueBackup(root, start), undefined);
  const { next } = backupSettings(root, plan, start);
  assert.equal(new Date(next).getHours(), 3);
  assert.equal(await runDueBackup(root, next - 1), undefined);
  const results = await Promise.all([
    runDueBackup(root, next, bigDisk),
    runDueBackup(root, next, bigDisk),
  ]);
  assert.equal(results.filter((v) => v === "saved").length, 1);
  const list = async () => (await full({ op: "fullList" })).items;
  const auto = (await list()).find((s) => s.automatic);
  assert.ok(auto);
  const due = status().next + 3 * 86400000;
  assert.equal(
    await runDueBackup(root, due, () => ({ bavail: 0, bsize: 4096 })),
    "space",
  );
  assert.equal(status().next, due + 3600000);
  assert.equal((await list()).length, 2);
  assert.equal(await runDueBackup(root, status().next, bigDisk), "saved");
  const items = await list();
  assert.equal(items.length, 2);
  assert.ok(items.some((i) => i.id === copy.id));
  assert.ok(!items.some((i) => i.id === auto.id));
  assert.throws(() => backupSettings(root, plan, start), /conflict/);
  backupSettings(root, {
    ...plan,
    frequency: "off",
    revision: status().revision,
  });
  assert.equal(status().next, null);
  assert.equal((await list()).length, 2);
});
test("weekly policy leaves unexpected files untouched and skips missing source data", async () => {
  const { root, full, original } = await completeFixture();
  assert.throws(() => backupSettings(root, { ...plan, keep: 0 }));
  const start = new Date(2026, 0, 1, 3).getTime();
  const { next } = backupSettings(
    root,
    { ...plan, frequency: "weekly" },
    start,
  );
  assert.equal(new Date(next).getDay(), 0);
  const status = () => backupSettings(root, { op: "scheduleGet" });
  await runDueBackup(root, next, bigDisk);
  const auto = (await full({ op: "fullList" })).items.find((i) => i.automatic);
  const path = join(root, "full-backups", auto.id, "other.txt");
  writeFileSync(path, "private");
  assert.equal(await runDueBackup(root, status().next, bigDisk), "retention");
  assert.equal(readFileSync(path, "utf8"), "private");
  renameSync(original, join(root, "hidden"));
  assert.equal(await runDueBackup(root, status().next, bigDisk), "failed");
  assert.equal((await full({ op: "fullList" })).items.length, 3);
});

test("full verification detects missing and altered content without using the current library", async () => {
  const { root, full, copy, bucket, fileId, original } =
    await completeFixture();
  const input = { op: "fullVerify", id: copy.id, sha256: copy.sha256 };
  const file = asset(join(root, "full-backups", copy.id), bucket, fileId);
  const verify = () => full(input);
  assert.deepEqual(await verify(), { verified: 1, issues: [] });
  writeFileSync(file, "edit");
  const report = await verify();
  assert.equal(report.issues[0].reason, "内容校验不符");
  assert.equal(report.issues[0].label, "old");
  assert.equal(readFileSync(original, "utf8"), "mock");
  writeFileSync(file, "x");
  assert.equal((await verify()).issues[0].reason, "大小不符");
  renameSync(file, join(root, "detached"));
  assert.equal((await verify()).issues[0].reason, "文件缺失");
  assert.equal((await full({ op: "fullList" })).items.length, 1);
  await assert.rejects(full({ ...input, id: "../database" }));
  await assert.rejects(full({ ...input, sha256: "changed" }));
  await assert.rejects(fullBackup(root, input, validate, AbortSignal.abort()), {
    name: "AbortError",
  });
});

test("verification works before SQLite activation and never creates a live database", async () => {
  const { root, copy } = await completeFixture();
  const target = mkdtempSync(join(tmpdir(), "uta-verify-"));
  cpSync(join(root, "full-backups"), join(target, "full-backups"), {
    recursive: true,
  });
  const input = { op: "fullVerify", id: copy.id, sha256: copy.sha256 };
  const verify = () => fullBackup(target, input, validate);
  assert.deepEqual(await verify(), { verified: 1, issues: [] });
  writeFileSync(
    join(target, "full-backups", copy.id, "database.sqlite"),
    "bad",
  );
  await assert.rejects(verify());
  assert.equal(existsSync(join(target, "database.sqlite")), false);
});
