import { chromium } from "playwright-core";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  p.setDefaultTimeout(6000);
  const calls = [],
    errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const lines = Array.from("あいうえおかきくけこさし").map((jp, i) => ({
    n: i + 1,
    jp,
    zh: "含义",
    words: [[jp, jp, jp, "名词", "意思", "", ""]],
    grammar: [],
    summary: "讲解",
    structure: "原文",
  }));
  await p.route("**/api/study", (route) => {
    const input = route.request().postDataJSON();
    calls.push(input);
    if (calls.length === 1)
      return route.fulfill({ status: 502, json: { error: "balance" } });
    return route.fulfill({
      json: {
        raw: JSON.stringify({
          lines: calls.length === 2 ? lines.slice(0, 11) : lines.slice(11),
        }).replace('"grammar":[]', '"grammar":'),
        tokens: 1234,
      },
    });
  });
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await p.goto("http://127.0.0.1:5173/");
  await click("开始练习");
  await p.locator(".lyricTool input[type=file]").setInputFiles({
    name: "test.lrc",
    mimeType: "text/plain",
    buffer: Buffer.from(
      lines
        .map(({ jp }, i) => "[00:" + String(i).padStart(2, "0") + "]" + jp)
        .join("\n"),
    ),
  });
  await click("加入当前版本");
  await p.getByText(/已加入 12 句/).waitFor();
  await click("学习模式");
  await click("整曲 AI 解析");
  await click("DeepSeek API");
  const settings = p.locator('.analysisDialog button[aria-label="设置"]');
  await settings.click();
  const key = p.getByLabel("DeepSeek API Key");
  await key.fill("dummy-key");
  await click("保存设置");
  assert.equal(calls.length, 0);
  await p.screenshot({ path: ".test-deepseek.png" });
  assert(
    await p
      .locator(".analysisDialog")
      .evaluate((d) => d.scrollWidth <= d.clientWidth + 1),
  );
  await click("开始解析 · 12 句");
  await p.getByText(/账户余额不足/).waitFor();
  await click("开始解析 · 12 句");
  await p.getByText(/校验通过 11 句/).waitFor();
  await p.getByText(/已将 1 处缺值的 grammar/).waitFor();
  assert.match(calls[1].prompt, /"grammar":\[\]/);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].model, "deepseek-flash");
  assert.equal(calls[1].mode, "deepRead");
  assert.match(calls[1].prompt, /需要返回的编号：1,2,3,4,5,6,7,8,9,10,11,12/);
  await p.getByRole("button", { name: /DeepSeek 补答/ }).click();
  await p.getByText(/校验通过 12 句/).waitFor();
  assert.equal(calls.length, 3);
  assert.match(calls[2].prompt, /需要返回的编号：12/);
  await click("应用到当前版本 · 12 句");
  await p.reload();
  await click("继续练习");
  await click("学习模式");
  await click("整曲 AI 解析");
  await settings.click();
  assert.equal(await key.inputValue(), "dummy-key");
  await click("关闭设置");
  await click("关闭解析");
  await click("练习手帐");
  const [backup] = await Promise.all([
    p.waitForEvent("download"),
    click("导出备份"),
  ]);
  assert(!(await readFile(await backup.path(), "utf8")).includes("dummy-key"));
  await click("设置");
  await click("清除密钥");
  await click("确认清除");
  assert(
    !(await p.evaluate(() =>
      JSON.stringify(localStorage).includes("dummy-key"),
    )),
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS DeepSeek single request, manual retry, repair, shared key, mobile",
  );
} finally {
  await browser.close();
}
