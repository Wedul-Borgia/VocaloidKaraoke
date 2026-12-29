import assert from "node:assert/strict";
import test from "node:test";
import { readModel } from "../src/features/companion/local.ts";

function file(path, content = "") {
  return Object.assign(new File([content], path.split("/").at(-1)), {
    webkitRelativePath: "folder/sub/" + path,
  });
}
const manifest = (path = "images/1.png") =>
  file(
    "test.model3.json",
    JSON.stringify({ FileReferences: { Moc: "a.moc3", Textures: [path] } }),
  );
const moc = file("a.moc3", "MOC3");
const texture = file("images/1.png");

test("伴侣按清单相对路径读取，仅保留所需文件", async () => {
  const model = await readModel([
    file("1.png"),
    manifest(),
    texture,
    moc,
    file("无关文件.txt"),
  ]);
  assert.equal(model.name, "test");
  assert.deepEqual(model.textures, [texture]);
  assert.deepEqual(model.expressions, {});
});
test("模型目录与贴图缺失时给出提示", async () => {
  await assert.rejects(readModel([]), /只含一个/);
  await assert.rejects(readModel([manifest(), manifest()]), /只含一个/);
  await assert.rejects(readModel([manifest(), moc]), /1.png/);
  await assert.rejects(
    readModel([manifest(), file("a.moc3", "xxxx"), texture]),
    /数据无效/,
  );
});
test("伴侣拒绝外部地址和越界路径", async () => {
  for (const ref of [
    "https://example.com/1.png",
    "../1.png",
    "/1.png",
    "file:///1.png",
    "images/../1.png",
  ]) {
    await assert.rejects(readModel([manifest(ref), moc, texture]), /本地资源/);
  }
});

test("只启用存在并符合参数格式的本地动作", async () => {
  const body = JSON.stringify({
    Parameters: [{ Id: "Param1", Value: 1, Blend: "Add" }],
  });
  const model = await readModel([
    manifest(),
    moc,
    texture,
    file("葱.exp3.json", body),
    file("QQ人.exp3.json", body),
    file("比心.exp3.json", "bad json"),
    file("脸红.exp3.json", "{}"),
  ]);
  assert.deepEqual(Object.keys(model.expressions), ["拿葱", "Q版"]);
});
test("气泡与本轮练习数量一致，空计划不启动", async () => {
  const { practiceHint } = await import("../src/features/companion/hints.ts");
  const plan = { words: [], sentences: [], reviewed: 0 };
  assert.equal(practiceHint(plan, false).start, false);
  assert.match(practiceHint({ ...plan, reviewed: 4 }, true).text, /4 项/);
  const due = practiceHint({ ...plan, words: [1], sentences: [1, 2] }, true);
  assert.equal(due.start, true);
  assert.match(due.text, /1 处生词、2 句歌词/);
});
