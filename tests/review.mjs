import { chromium } from "playwright-core";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { sample } from "../src/domain/model.ts";

const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  p.setDefaultTimeout(8000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const click = (name) =>
    (name === "练习手帐" || name === "生词本" ? p.getByRole("navigation") : p)
      .getByRole("button", { name, exact: true })
      .click();
  const assertWidth = async () =>
    assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  const song = sample(),
    [first, second, third] = song.versions[0].lines;
  const date = Date.now();
  const term = (surface, reading, meaning) => ({
    base: surface,
    surface,
    reading,
    meaning,
    pos: "名词",
    learned: false,
    bookmarked: true,
  });
  const station = term("駅", "えき", "车站、站点");
  first.terms = [station, term("時計", "とけい", "钟表")];
  second.terms = [term("夕焼け", "ゆうやけ", "晚霞")];
  // A previous segmentation no longer matches the current lyrics.
  second.terms[0].surface = "夕焼け空";
  third.jp = "次の駅へ行こう";
  third.kana = "つぎのえきへいこう";
  third.zh = "去下一站吧";
  third.terms = [{ ...station, meaning: "站点，下一站", learned: true }];
  first.word = true;
  first.grade = "已唱顺";
  second.grade = "还会卡";
  third.grade = "能跟唱";
  song.versions[0].lines.forEach((l, i) => {
    l.date = date - i * 3600000;
    song.history.push({
      key: "demo",
      line: l.id,
      title: i ? l.grade : "还会卡",
      note: l.jp,
      ref: "",
      date: l.date,
    });
  });
  song.history.push(
    {
      key: "demo",
      line: "",
      title: "我的翻唱",
      note: "第一次完整录音",
      ref: "take-01.wav",
      date: date - 86400000,
    },
    {
      key: "demo",
      line: "",
      title: "练习心得",
      note: "长音留足一拍",
      ref: "",
      date: date - 2 * 86400000,
    },
  );
  await p.goto("http://127.0.0.1:5173/");
  await click("练习手帐");
  await p.locator("input[type=file]").setInputFiles({
    name: "review.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ version: 1, songs: [song] })),
  });
  await click("导入并覆盖冲突");
  const rows = p.locator(".reviewList summary"),
    body = p.locator(".reviewBody");
  await body.getByText("当前 · 已唱顺").waitFor();
  assert.equal(await rows.count(), 5);
  await p.getByText("曲库已导入").waitFor({ state: "hidden" });
  await p.screenshot({
    animations: "disabled",
    path: ".test-v118-journal.png",
  });
  await click("我的翻唱");
  assert.equal(await rows.count(), 1);
  assert.match(await body.innerText(), /take-01.wav/);
  await click("待复习");
  assert.equal(await rows.count(), 2);
  await p.getByLabel("自评筛选").selectOption("能跟唱");
  assert.equal(await rows.count(), 1);
  await p.getByLabel("搜索手帐").fill("黄昏 下一站");
  await click("练习本句");
  await click("返回手帐");
  assert.equal(await p.getByLabel("搜索手帐").inputValue(), "黄昏 下一站");
  assert.equal(await p.getByLabel("自评筛选").inputValue(), "能跟唱");
  await click("清除筛选");
  await rows.first().press("ArrowDown");
  assert.match(await body.innerText(), /下一站/);
  await click("精读本句");
  await p.getByRole("button", { name: "精读 駅", exact: true }).waitFor();
  await click("返回手帐");
  assert.match(await body.innerText(), /下一站/);
  await click("生词本");
  await rows.first().waitFor();
  assert.equal(await rows.count(), 3);
  const sources = p.locator(".wordBook article");
  assert.equal(await sources.count(), 2);
  await p.screenshot({ animations: "disabled", path: ".test-v118-book.png" });
  await rows.last().click();
  await click("打开词卡");
  await p.getByText(/原句的分词已变化/).waitFor();
  assert.equal(await p.locator(".wordCard").count(), 0);
  await click("返回生词本");
  assert.match(await body.innerText(), /夕焼け空/);
  await p.getByLabel("搜索生词").fill("ｴｷ 站点");
  await p.getByLabel("生词歌曲").selectOption("demo");
  assert.equal(await rows.count(), 1);
  await sources.last().getByText("打开词卡").click();
  await p.locator(".wordCard").waitFor();
  assert.match(await p.locator(".wordCard").innerText(), /駅/);
  await click("关闭词卡");
  await click("返回生词本");
  assert.equal(await p.getByLabel("搜索生词").inputValue(), "ｴｷ 站点");
  assert.equal(await p.getByLabel("生词歌曲").inputValue(), "demo");
  assert.match(await p.locator("article[data-resume]").innerText(), /下一站/);
  await click("未掌握");
  assert.equal(await sources.count(), 1);
  await click("标为掌握");
  await p.getByText("没有匹配的结果").waitFor();
  await p.locator(".reviewTabs").getByText("已掌握").click();
  assert.equal(await sources.count(), 2);
  await sources.first().getByText("已掌握").click();
  assert.equal(await sources.count(), 1);
  await click("清除筛选");
  await click("整句收藏");
  assert.match(await body.innerText(), /钟表/);
  await click("全部单词");
  await p.setViewportSize({ width: 390, height: 844 });
  await p.locator(".reviewReader").waitFor({ state: "detached" });
  await rows.first().click();
  await assertWidth();
  await p.screenshot({
    animations: "disabled",
    path: ".test-v118-mobile.png",
    fullPage: true,
  });
  await sources.first().getByText("移除").click();
  await click("确认移除");
  assert.equal(await sources.count(), 1);
  await p.getByRole("alertdialog").waitFor({ state: "detached" });
  await p.setViewportSize({ width: 320, height: 700 });
  await p.waitForFunction(() => document.body.scrollWidth <= innerWidth);
  await assertWidth();
  await click("练习手帐");
  await assertWidth();
  await p.reload();
  await click("练习手帐");
  const [file] = await Promise.all([
    p.waitForEvent("download"),
    click("导出备份"),
  ]);
  const saved = JSON.parse(await readFile(await file.path(), "utf8")).songs[0]
    .versions[0].lines;
  assert.equal(saved[0].terms[0].bookmarked, false);
  assert.equal(saved[0].terms[0].meaning, "车站、站点");
  assert.equal(saved[2].terms[0].learned, true);
  assert.deepEqual(errors, []);
  console.log(
    "PASS journal, sources, direct card, filters, return, mobile, persistence",
  );
} finally {
  await browser.close();
}
