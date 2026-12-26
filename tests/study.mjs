import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage({ viewport: { width: 1366, height: 900 } });
  const errors = [],
    requests = [];
  p.on("pageerror", (e) => {
    errors.push(e);
    console.error(e);
  });
  p.setDefaultTimeout(9000);
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await p.route("**/api/study", (route) => {
    const req = route.request().postDataJSON();
    requests.push(req);
    return route.fulfill({
      json: {
        items: req.lines.map(() => ({
          meaning: "模拟释义",
          grammar: "模拟语法",
          example: "例句",
        })),
      },
    });
  });
  await p.goto("http://127.0.0.1:5173/");
  await click("开始练习");
  await click("学习模式");
  await p.locator(".wordRow").first().waitFor();
  await click("播放");
  await p.locator(".lyrics .sung-char").first().click();
  await p.locator(".wordCard").waitFor();
  await p.waitForFunction(() => document.querySelector("audio").paused);
  await click("关闭词卡");
  await click("下一句");
  await p
    .locator(".segments")
    .getByRole("button", { name: "追いかけ", exact: true })
    .waitFor();
  await p.screenshot({ path: ".test-study.png" });
  await click("追いかけ");
  assert(
    (await p.getByText("Jisho").getAttribute("title")).includes("追いかける"),
  );
  await click("收藏单词");
  await p.getByRole("button", { name: "已收藏", exact: true }).waitFor();
  await click("关闭词卡");

  await p.getByText(/这是动词的て形/).waitFor();
  assert.equal(requests.length, 0);
  await p.setViewportSize({ width: 390, height: 844 });
  await click("追いかけ");
  await p.screenshot({ path: ".test-study-mobile.png" });
  assert.equal(await p.getByText("AI 解释这个词").count(), 0);
  await click("关闭词卡");
  assert.equal(
    await p.getByRole("button", { name: "AI", exact: true }).count(),
    0,
  );
  await click("设置");
  await p.getByLabel("DeepSeek API Key").fill("fake-secret");
  await p.getByRole("checkbox", { name: /在此浏览器/ }).uncheck();
  await click("保存设置");
  assert(
    await p.evaluate(
      () =>
        document.body.scrollWidth <= innerWidth &&
        !JSON.stringify(localStorage).includes("fake-secret"),
    ),
  );
  await p.reload();
  await click("生词本");
  await p.locator("summary").filter({ hasText: "追いかける" }).click();
  await click("标为掌握");
  await click("练习手帐");
  const [file] = await Promise.all([
    p.waitForEvent("download"),
    click("导出备份"),
  ]);
  const backup = await readFile(await file.path(), "utf8");
  assert(!backup.includes("fake-secret"));
  assert(JSON.parse(backup).songs[0].versions[0].lines[1].terms[0].learned);
  assert.equal(errors.length, 0);
  console.log("PASS word, grammar, pause, collection, backup, temporary key");
} finally {
  await b.close();
}
