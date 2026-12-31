import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({
    viewport: { width: 1366, height: 920 },
    permissions: ["clipboard-read", "clipboard-write"],
  });
  p.setDefaultTimeout(6000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("request", (r) => {
    if (r.url().includes("/api/") && !(new URL(r.url()).pathname === "/api/storage" && r.postData() === '{"op":"status"}')) errors.push(r.url());
  });
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const clipboard = async () =>
    (await p.evaluate(() => navigator.clipboard.readText())).replaceAll(
      "\r",
      "",
    );
  const dialog = p.locator(".analysisDialog");
  const field = p.getByLabel("AI 解析结果");
  const rows = Array.from("あいうえおかきくけこさあ").map((jp, i) => ({
    n: i + 1,
    jp,
    zh: "词义" + i,
    words: [[jp, jp, jp, "名词", "示例", "", ""]],
    summary: "讲解",
    structure: "原文",
    grammar: [],
  }));
  const open = async () => {
    await click("学习模式");
    await click("整曲 AI 解析");
  };
  await p.goto("http://127.0.0.1:5173/");
  await click("开始练习");
  await p.locator(".lyricTool input[type=file]").setInputFiles({
    name: "batch.lrc",
    mimeType: "text/plain",
    buffer: Buffer.from(
      rows
        .map(({ jp }, i) => "[00:" + String(i).padStart(2, "0") + "]" + jp)
        .join("\n"),
    ),
  });
  await click("加入当前版本");
  await p.getByText(/已加入 12 句/).waitFor();
  await open();
  await p.getByLabel("解析深度").selectOption("深度");
  await click("复制提示词 · 11 句");
  assert.match(await clipboard(), /需要返回的编号：1,2,3,4,5,6,7,8,9,10,11\n/);
  assert((await clipboard()).includes('"n":12,'));
  await dialog.screenshot({ path: ".test-batch19.png" });
  const invalid = { ...rows[1], grammar: null };
  await field.fill(
    JSON.stringify({ lines: [rows[0], invalid, rows[2], rows[3]] }).slice(
      0,
      -2,
    ) + ',{"n":5,"',
  );
  await click("校验并预览");
  await click("提取完整条目 · 4 句");
  await click("复制缺失及异常句提示词 · 8 句");
  assert.match(await clipboard(), /需要返回的编号：2,5,6,7,8,9,10,11\n/);
  assert.match(await clipboard(), /grammar/);
  const repair = p.getByLabel("补答 JSON");
  await repair.fill(JSON.stringify([rows[0]]));
  await click("合并补答并校验");
  await p.getByText(/不在本次补答范围/).waitFor();
  await repair.fill(JSON.stringify([rows[1], rows[4]]));
  await click("合并补答并校验");
  await p.getByText(/校验通过 6 句 · 异常 0 项/).waitFor();
  await click("暂存已选结果");
  await p.getByText(/已暂存 5 句/).waitFor();
  await click("关闭解析");
  await p.reload();
  await click("继续练习");
  await open();
  await click("复制提示词 · 6 句");
  assert.match(await clipboard(), /需要返回的编号：6,7,8,9,10,11\n/);
  await field.fill(JSON.stringify(rows.slice(5, 11)));
  await click("校验并预览");
  await click("应用到当前版本 · 12 句");
  await dialog.waitFor({ state: "hidden" });
  await click("整曲 AI 解析");
  assert.equal(await p.locator(".draftInfo").count(), 0);
  assert.equal(await p.getByLabel("解析状态").count(), 0);
  const [file] = await Promise.all([
    p.waitForEvent("download"),
    click("导出精读 JSON"),
  ]);
  const out = JSON.parse(await readFile(await file.path(), "utf8"));
  assert.equal(out.lines.length, 12);
  assert.equal(out.lines[11].zh, rows[0].zh);
  assert(!("note" in out.lines[0]));
  await p.setViewportSize({ width: 375, height: 812 });
  assert(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth + 1));
  await p.screenshot({ path: ".test-batch19mobile.png" });
  assert.deepEqual(errors, []);
  console.log(
    "PASS full song, context, recovery, selective repair, reload, reuse and export",
  );
} finally {
  await browser.close();
}
