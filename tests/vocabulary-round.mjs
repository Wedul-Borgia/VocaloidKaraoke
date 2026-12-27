import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { sample } from "../src/domain/model.ts";
import { readFile } from "node:fs/promises";

const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({
    viewport: { width: 1366, height: 768 },
    reducedMotion: "reduce",
  });
  p.setDefaultTimeout(12000);
  const errors = [];
  p.on("pageerror", (err) => errors.push(err.message));
  const button = (name) => p.getByRole("button", { name, exact: true }).first();
  const click = (name) => button(name).click();
  const book = () =>
    p.getByRole("navigation").getByRole("button", { name: "生词本" }).click();
  const song = sample(),
    v = song.versions[0],
    [first, second, third] = v.lines;
  v.pos = 7200;
  const term = (surface, reading, meaning) => ({
    surface,
    base: surface,
    reading,
    meaning,
    pos: "名词",
    learned: false,
    bookmarked: true,
  });
  const station = term("駅", "えき", "车站、站点");
  first.terms = [
    station,
    term("時計", "とけい", "钟表"),
    { ...term("鳴る", "なる", "响起"), bookmarked: false },
  ];
  second.terms = [
    term("夕焼け空", "ゆうやけぞら", "晚霞"),
    { ...term("雲", "くも", "云"), learned: true },
  ];
  third.jp = "次の駅へ行こう";
  third.kana = "つぎのえきへいこう";
  third.zh = "去下一站吧";
  third.terms = [{ ...station, meaning: "站点，下一站" }];
  first.date = 300;
  second.date = 200;
  third.date = 100;
  await p.goto(process.env.TEST_URL || "http://127.0.0.1:5173/");
  await click("练习手帐");
  await p.locator("input[type=file]").setInputFiles({
    name: "round.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ version: 1, songs: [song] })),
  });
  await click("导入并覆盖冲突");
  await p.getByText("曲库已导入").waitFor();
  await book();
  const start = button("开始复习"),
    card = p.locator(".roundCard"),
    progress = p.locator(".roundHeader progress");
  await p.getByLabel("搜索生词").fill("站点");
  assert.match(await start.innerText(), /2 处/);
  await click("开始复习");
  await card.waitFor();
  assert.equal(await progress.getAttribute("max"), "2");
  assert.equal(await p.locator(".roundAnswer").count(), 0);
  await click("查看释义");
  await card.getByText("车站、站点", { exact: true }).waitFor();
  await button("播放").waitFor();
  await p.waitForFunction(() =>
    document.querySelector(".roundAudio .repeatWord:enabled"),
  );
  await p.locator("audio").evaluate((a) => (window.testAudio = a));
  await click("连听 3 遍");
  await card.getByText("2 / 3", { exact: true }).waitFor();
  await p.screenshot({ path: ".test-v124-round.png", animations: "disabled" });
  await click("听原句");
  await button("停止原句").waitFor();
  await click("已掌握");
  await p.waitForFunction(
    () => document.querySelector(".roundHeader progress")?.value === 1,
  );
  assert(
    await p.evaluate(
      () => window.testAudio === document.querySelector("audio"),
    ),
  );
  assert.equal(await p.locator(".roundAnswer").count(), 0);
  await p.waitForFunction(
    () =>
      document.querySelector("audio").paused &&
      document.querySelector("audio").currentTime >= 9.9,
  );
  await click("听原句");
  await p.waitForFunction(
    () =>
      !document.querySelector("audio").paused &&
      document.querySelector("audio").currentTime >= 9.9,
  );
  await click("停止原句");
  await click("查看释义");
  await card.getByText("站点，下一站", { exact: true }).waitFor();
  for (const [width, height] of [
    [390, 844],
    [320, 640],
    [667, 375],
    [768, 1024],
    [944, 740],
  ]) {
    await p.setViewportSize({ width, height });
    await p.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done(true))),
        ),
    );
    if (width === 390) {
      await p.screenshot({
        path: ".test-v124-phone.png",
        animations: "disabled",
        fullPage: true,
      });
      assert(
        await p
          .locator(".screen")
          .evaluate((el) => getComputedStyle(el).backgroundImage !== "none"),
      );
    }
    assert(
      await p.evaluate(
        () =>
          document.body.scrollWidth <= innerWidth &&
          [...document.querySelectorAll(".roundCard button")].every(
            (el) => el.scrollWidth <= el.clientWidth + 1,
          ),
      ),
      width + "px overflow",
    );
  }
  await p.setViewportSize({ width: 1366, height: 768 });
  await click("稍后再练");
  const result = p.locator(".roundResult");
  await result.waitFor();
  await p
    .locator(".vocabRound")
    .screenshot({ path: ".test-v124-result.png", animations: "disabled" });
  assert.match(await result.innerText(), /已掌握 1 处 · 稍后再练 1 处/);
  assert.equal(await p.locator("audio").count(), 0);
  await click("再练未掌握的词");
  await card.waitFor();
  assert.equal(await progress.getAttribute("max"), "1");
  await click("稍后再练");
  await click("完成复习");
  assert.equal(await p.getByLabel("搜索生词").inputValue(), "站点");
  assert.match(await start.innerText(), /1 处/);
  await p.getByLabel("搜索生词").fill("");
  assert.match(await start.innerText(), /3 处/);
  await p.getByLabel("搜索生词").fill("晚霞");
  await click("开始复习");
  await card.getByText(/分词已变化/).waitFor();
  assert(await button("听片段").isDisabled());
  await click("听原句");
  await button("停止原句").waitFor();
  await click("返回生词本");
  await p.reload();
  await book();
  assert.match(await start.innerText(), /3 处/);
  await click("练习手帐");
  const file = p.waitForEvent("download");
  await click("导出备份");
  const backup = JSON.parse(await readFile(await (await file).path(), "utf8"));
  const saved = backup.songs.find((s) => s.id === song.id).versions[0];
  assert.equal(saved.pos, v.pos);
  assert.deepEqual(
    saved.lines.map((l) => l.terms.map((t) => t.learned)),
    [[true, false, false], [false, true], [false]],
  );
  // Two answers in a row on the same lyric must compose, not overwrite one another.
  await book();
  await p.getByLabel("搜索生词").fill("駅の時計");
  await p
    .locator(".wordBook article")
    .getByRole("button", { name: "取消掌握", exact: true })
    .click();
  await start.filter({ hasText: "2 处" }).waitFor();
  await start.click();
  await click("已掌握");
  await card.locator("h2").filter({ hasText: "時計" }).waitFor();
  await click("已掌握");
  await result.waitFor();
  assert.match(await result.innerText(), /已掌握 2 处 · 稍后再练 0 处/);
  assert.equal(await button("再练未掌握的词").count(), 0);
  await click("完成复习");
  assert.equal(await start.count(), 0);
  await p.reload();
  await book();
  await p.getByLabel("搜索生词").fill("駅の時計");
  await p.locator(".reviewTabs").getByText("已掌握").click();
  assert.equal(await p.locator(".reviewList summary").count(), 2);
  assert.deepEqual(errors, []);
  console.log(
    "PASS filtered review, independent sources, repeat, replay, retry, progress, mobile and backup",
  );
} finally {
  await browser.close();
}
