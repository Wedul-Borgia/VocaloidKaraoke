import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage();
  p.setDefaultTimeout(7000);
  await p.goto(process.env.TEST_URL || "http://127.0.0.1:5173/");
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await click("开始练习");
  const rows = Array.from(
    { length: 45 },
    (_, i) =>
      "[00:" +
      String(i).padStart(2, "0") +
      "]" +
      (i === 42 ? "ありがとう" : "明日と空" + i),
  );
  await p.locator(".lyricTool input[type=file]").setInputFiles({
    name: "long.lrc",
    mimeType: "text/plain",
    buffer: Buffer.from(rows.join("\n")),
  });
  await click("加入当前版本");
  await p.getByText(/已加入 45 句/).waitFor();
  await click("编辑模式");
  await p.getByLabel("检查项目").selectOption("缺少翻译");
  async function locate(i) {
    await p.locator(".cueList .cueTime").nth(i).click();

    const row = p.locator(".cueList .selected");
    await row.waitFor();
    assert.equal(
      await row.locator("button").first().getAttribute("title"),
      rows[i].slice(7),
    );
    assert(
      await row.evaluate((el) => {
        const a = el.getBoundingClientRect(),
          b = el.parentElement.getBoundingClientRect();
        return a.top >= b.top - 1 && a.bottom <= b.bottom + 1;
      }),
    );
  }
  await locate(37);
  const search = p.getByLabel("搜索歌词或读音");
  const selected = p.locator(".cueRow.selected");
  await selected.locator("rt").first().click();
  await p.getByLabel("平假名读音").waitFor();
  await selected
    .locator("[data-part]")
    .last()
    .click({ modifiers: ["Shift"] });
  assert.match(await p.locator(".rubyEditor strong").innerText(), /明日と空37/);
  await click("关闭");
  await search.fill("星");
  await p.getByText(/没有匹配的歌词/).waitFor();
  await search.fill("ソラ37");
  assert.equal(await p.locator(".cueRow").count(), 1);
  await click("下一句");
  await selected.getByText("筛选外").waitFor();
  assert.equal(await search.inputValue(), "ソラ37");
  await search.fill("");
  await locate(42);
  assert.equal(await selected.locator(".cueWords").innerText(), "ありがとう");
  await locate(3);
  await p.locator('.cueRow.selected [data-action="编辑"]').click();
  await p.getByLabel("中文译文").fill("谢谢");
  await click("保存本句");
  await p.getByText("已保存", { exact: true }).waitFor();
  await p.getByLabel("检查项目").selectOption("全部");
  await search.fill("谢谢");
  assert.equal(await p.locator(".cueRow").count(), 1);
  await search.fill("");
  await locate(2);
  await p
    .locator(".cueTime")
    .nth(4)
    .click({ modifiers: ["Shift"] });
  assert.equal(await p.locator(".cueRow.inRange").count(), 3);
  console.log(
    "PASS long list selection, kana and Chinese search, filtered follow, Shift range and lyric selection",
  );
} finally {
  await b.close();
}
