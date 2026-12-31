import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { sample, validate } from "../src/domain/model.ts";
import { dailyPlan, localDay } from "../src/domain/daily.ts";
import { libraryIndex } from "../src/domain/library.ts";
const song = sample(),
  v = song.versions[0];
const term = {
  surface: "駅",
  base: "駅",
  pos: "名词",
  reading: "えき",
  meaning: "车站",
  learned: false,
};
v.pos = 7400;
v.lines[0].terms = [
  term,
  {
    ...term,
    surface: "時計",
    base: "時計",
    reading: "とけい",
    meaning: "钟表",
    learned: true,
  },
];
v.lines[1].grade = "还会卡";
v.lines[1].date = Date.now() - 4 * 86400000;
v.lines[2].grade = "已唱顺";
v.lines[2].date = Date.now() - 2 * 86400000;
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({
    viewport: { width: 1366, height: 768 },
    reducedMotion: "reduce",
  });
  const errors = [];
  const requests = [];
  await p.addInitScript(()=>localStorage.setItem("uta:deepseek:profile",JSON.stringify({key:"test-only",model:"deepseek-flash"})));
  await p.route("**/api/study", route=>{
    requests.push(route.request().postDataJSON());
    return route.fulfill({json:{answer:"2\n先复习词义，再练习难句。"}});
  });
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(10000);
  const button = (name) => p.getByRole("button", { name, exact: true }).first();
  const click = (name) => button(name).click();
  const daily = p.locator(".dailyPractice");
  const snap = (name) =>
    p.screenshot({
      path: ".test-v127-" + name + ".png",
      animations: "disabled",
      fullPage: true,
    });
  await p.goto(process.env.TEST_URL || "http://127.0.0.1:5173/", {
    timeout: 40000,
  });
  await daily.waitFor();
  assert.equal(await button("开始今日练习").count(), 0);
  await click("练习手帐");
  await p.locator("input[type=file]").setInputFiles({
    name: "plan.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ version: 1, songs: [song] })),
  });
  await click("导入并覆盖冲突");
  await p.getByText("曲库已导入").waitFor();
  await click("首页");
  await click("5 分钟");
  await daily.getByText("私人练歌教练").click();
  await button("开始难句拆练").waitFor();
  assert.equal(requests.length,0);
  await click("生成 AI 建议");
  await button("开始综合复习").waitFor();
  assert.equal(requests.length,1);
  assert.equal(requests[0].history.length,0);
  assert.ok(!requests[0].question.includes(song.name));
  assert.ok(!requests[0].question.includes(v.lines[1].jp));
  await daily.getByText("私人练歌教练").click();
  assert.equal(await button("5 分钟").getAttribute("aria-pressed"), "true");
  await daily.getByText(/查看清单/).click();
  assert.equal(await daily.locator("li").count(), 3);
  assert.match(await daily.innerText(), /逾期/);
  await p.getByText("曲库已导入").waitFor({ state: "hidden" });
  await snap("plan");
  for (const [width, height] of [
    [320, 640],
    [390, 844],
    [768, 1024],
    [1024, 768],
    [1366, 768],
  ]) {
    await p.setViewportSize({ width, height });
    await p.waitForTimeout(160);
    assert(
      await daily.evaluate(
        (d) =>
          d.scrollWidth <= d.clientWidth &&
          document.body.scrollWidth <= innerWidth,
      ),
      width + "px overflow",
    );
    if (width === 390) await snap("mobile");
  }
  await daily.getByText(/收起清单/).click();
  await snap("home");
  await click("开始今日练习");
  await click("查看释义");
  await click("稍后再练");
  await click("已掌握");
  await click("继续练习歌词");
  await button("停止 1/1").waitFor();
  assert.match(await p.locator(".trainingPanel").innerText(), /追着晚霞/);
  await click("返回首页");
  await daily.waitFor();
  assert.match(await daily.innerText(), /生词 0 处/);
  await click("开始今日练习");
  await button("停止 1/1").waitFor();
  await click("还会卡");
  await click("返回今日练习");
  await daily.getByText(/明天/).waitFor();
  await p.reload();
  await daily.getByText(/明天/).waitFor();
  assert.equal(await button("开始今日练习").count(), 0);
  assert.match(await daily.innerText(), /3 项已复习/);
  await click("练习手帐");
  const downloading = p.waitForEvent("download");
  await click("导出备份");
  const data = JSON.parse(
    await readFile(await (await downloading).path(), "utf8"),
  );
  validate(data);
  const saved = data.songs.find((s) => s.id === song.id);
  const version = saved.versions[0];
  assert.equal(version.pos, 7400);
  assert.equal(version.lines[0].terms[0].review.misses, 1);
  assert.equal(version.lines[0].terms[1].review.streak, 1);
  const tomorrow = dailyPlan(
    libraryIndex([saved]).lines,
    5,
    localDay(Date.now()) + 1,
  );
  assert.equal(tomorrow.due, 2);
  assert.deepEqual(errors, []);
  console.log(
    "PASS daily selection, narrow layouts, vocabulary to lyrics, early exit, same-grade review, reload, backup and tomorrow",
  );
} finally {
  await browser.close();
}
