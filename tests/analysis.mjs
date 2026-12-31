import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { example } from "../src/domain/reading/analysis.ts";
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage({
    viewport: { width: 1280, height: 900 },
    permissions: ["clipboard-read", "clipboard-write"],
  });
  p.setDefaultTimeout(6000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("request", (r) => {
    if (r.url().includes("/api/") && !(new URL(r.url()).pathname === "/api/storage" && r.postData() === '{"op":"status"}')) errors.push(r.url());
  });
  await p.goto("http://127.0.0.1:5173/");
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await click("开始练习");
  await p.locator(".lyricTool input[type=file]").setInputFiles({
    name: "song.lrc",
    mimeType: "text/plain",
    buffer: Buffer.from("[00:00]" + example.jp + "\n[00:06]舞い散る"),
  });
  await click("加入当前版本");
  await p.getByText(/已加入 2 句/).waitFor();
  await p.locator(".list button").first().click();
  await click("学习模式");
  await click("整曲 AI 解析");
  await click("复制提示词 · 2 句");
  assert.match(
    await p.evaluate(() => navigator.clipboard.readText()),
    /舞い散る/,
  );
  const field = p.getByLabel("AI 解析结果");
  await field.fill("bad");
  await click("校验并预览");
  await p.getByText(/JSON 不完整/).waitFor();
  const emptyGrammar = JSON.stringify({
    lines: [{ n: 1, ...example, grammar: [] }],
  }).replace('"grammar":[]', '"grammar":');
  await field.fill(emptyGrammar);
  await click("校验并预览");
  await p.getByText(/已将 1 处缺值的 grammar/).waitFor();
  assert.deepEqual(JSON.parse(await field.inputValue()).lines[0].grammar, []);
  await p.getByText(/校验通过 1 句 · 异常 0 项/).waitFor();
  await field.fill(
    JSON.stringify({
      lines: [
        { n: 1, ...example },
        { n: 2, ...example },
      ],
    }),
  );
  await click("校验并预览");
  await p.getByText(/校验通过 1 句 · 异常 1 项/).waitFor();
  await p.locator(".analysisIssue summary").click();
  await p.getByText(/首处差异/).waitFor();
  const row = p.getByLabel("异常条目 2");
  await p.getByLabel("应用第 1 句").uncheck();
  await row.fill(
    JSON.stringify({ n: 2, ...example, jp: "舞い散る", grammar: [["错误"]] }),
  );
  await click("替换并重新校验");
  await p
    .locator(".analysisIssue summary")
    .filter({ hasText: "grammar[0]" })
    .waitFor();
  assert.equal(await p.getByLabel("应用第 1 句").isChecked(), false);
  await row.fill(
    JSON.stringify({
      n: 2,
      ...example,
      jp: "舞い散る",
      words: [["舞い散る", "まいちる", "舞い散る", "动词", "飞舞", "飘落", ""]],
    }),
  );
  await click("替换并重新校验");
  await p.getByText(/校验通过 2 句 · 异常 0 项/).waitFor();
  await p.getByLabel("应用第 1 句").check();
  await p.getByLabel("应用第 2 句").uncheck();
  await click("暂存已选结果");
  await p.getByText(/已暂存 1 句/).waitFor();
  await p.setViewportSize({ width: 390, height: 844 });
  assert(
    await p
      .locator(".analysisDialog")
      .evaluate((d) => d.scrollWidth <= d.clientWidth + 1),
  );
  await click("应用到当前版本 · 1 句");
  await p
    .locator(".segments")
    .getByRole("button", { name: "飲み込まれる", exact: true })
    .waitFor();
  assert.match(await p.locator(".closeReading").innerText(), /被吞没/);
  await click("精读 飲み込まれる");
  assert.match(await p.locator(".wordCard").innerText(), /吞下/);
  assert.match(await p.locator(".wordCard").innerText(), /被吞没/);
  await click("关闭词卡");

  await p
    .getByText(/五段动词的被动形/)
    .first()
    .waitFor();
  await p.reload();
  await click("继续练习");
  await click("学习模式");
  await p.locator(".wordRow").first().waitFor();
  await click("整曲 AI 解析");
  await p.locator(".analysisDialog input[type=file]").setInputFiles({
    name: "batch.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        lines: [
          {
            n: 2,
            jp: "舞い散る",
            zh: "飘落",
            words: [
              [
                "舞い散る",
                "まいちる",
                "舞い散る",
                "动词",
                "飞舞飘落",
                "飘落",
                "",
              ],
            ],
            grammar: [],
            structure: "动词",
            summary: "花瓣飘落",
          },
        ],
      }),
    ),
  });
  await click("应用到当前版本 · 1 句");
  await p.locator(".analysisDialog").waitFor({ state: "hidden" });

  await p.setViewportSize({ width: 1300, height: 850 });
  await click("编辑精读");
  const ed = p.locator(".readingEditor");
  await ed.getByRole("button", { name: "飲み込まれる", exact: true }).click();
  await ed.getByLabel("拆分位置").selectOption("4");
  await ed.getByRole("button", { name: "拆分", exact: true }).click();
  await ed.getByRole("button", { name: "れる", exact: true }).waitFor();
  await click("合并右词");
  await click("撤销分词");
  await click("撤销分词");
  await ed.getByLabel("上下文解释").fill("经过校对的解释");
  await ed.getByLabel("句型 1").fill("被动形校对");
  await click("保存修改");
  await p.getByText("经过校对的解释", { exact: false }).first().waitFor();
  await p.reload();
  await click("继续练习");
  await click("学习模式");
  await p.getByText("经过校对的解释", { exact: false }).first().waitFor();
  await click("整曲 AI 解析");
  await field.fill(JSON.stringify({ lines: [{ n: 1, ...example }] }));
  await click("校验并预览");
  assert.equal(await p.getByLabel("应用第 1 句").isChecked(), false);
  await click("关闭解析");
  assert.deepEqual(errors, []);
  console.log("PASS 手动精读、复制、部分导入、移动布局、持久化及无 API 请求");
} finally {
  await b.close();
}
