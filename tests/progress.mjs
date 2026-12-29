import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { sample, validate } from "../src/domain/model.ts";
import { localDay } from "../src/domain/daily.ts";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({
    viewport: { width: 1366, height: 850 },
    reducedMotion: "reduce",
  });
  p.setDefaultTimeout(12000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const btn = (name) => p.getByRole("button", { name, exact: true }).first();
  const click = (name) => btn(name).click();
  const open = () => p.locator(".progressEntry").first().click();
  const ui = p.locator(".songInsights");
  const shot = (name) =>
    p.screenshot({
      path: ".test-v129-" + name + ".png",
      animations: "disabled",
    });
  const song = sample(),
    v = song.versions[0],
    now = Date.now(),
    day = localDay(now);

  v.practiceMs = Object.fromEntries(
    Array.from({ length: 14 }, (_, i) => [
      day - i,
      (2 + (((i + 1) * 7) % 19)) * 60000,
    ]),
  );
  const n = 36;
  const first = v.lines;
  v.lines = Array.from({ length: n }, (_, i) => ({
    ...first[i % 3],
    id: "l" + i,
    a: i * 5000,
    b: i * 5000 + 5000,
    understood: i % 5 !== 3,
    memorized: i % 4 === 1,
    grade: ["已唱顺", "已唱顺", "还会卡", "能跟唱", "", "已唱顺"][i % 6],
    date: now - i * 3600000,
  }));
  v.lines[0].understood = false;
  v.lines[0].terms = [
    {
      surface: "駅",
      base: "駅",
      pos: "名词",
      reading: "えき",
      meaning: "车站",
      learned: true,
    },
  ];
  song.history = v.lines
    .filter((l) => l.grade)
    .map((l) => ({
      key: v.key,
      line: l.id,
      date: l.date,
      title: l.grade,
      note: l.jp,
      ref: "",
    }));
  song.history.push({ ...song.history[2], date: now - 5 * 86400000 });
  song.versions.push({
    ...sample().versions[0],
    key: "yt:abcdefghijk",
    url: "https://youtu.be/abcdefghijk",
    label: "第二版",
    lines: [],
  });
  const data = { version: 1, songs: [song] };
  validate(data);
  await p.goto("http://127.0.0.1:5173/", { timeout: 45000 });
  await click("练习手帐");
  await p.locator("input[type=file]").setInputFiles({
    name: "progress.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(data)),
  });
  await click("导入并覆盖冲突");
  await p.getByText("曲库已导入").waitFor();
  await click("首页");
  await open();
  await ui.waitFor();
  await p.getByText("曲库已导入").waitFor({ state: "hidden" });
  assert.equal(await ui.locator(".learnMap button").count(), n);
  assert.match(await ui.innerText(), /生词已掌握 1 \/ 1/);
  await shot("overview");
  await click("前一周");
  await ui.getByText("上周练唱").waitFor();
  await click("后一周");
  await click("易卡歌词");
  await ui.locator(".learnHistory button").first().click();
  assert.match(await ui.locator(".learnFocus").innerText(), /卡顿 2 次/);
  await click("自评历史");
  assert.equal(
    await ui.locator(".learnHistory button").count(),
    song.history.length,
  );
  await click("逐句热力图");
  await p.getByLabel("分析版本").selectOption("yt:abcdefghijk");
  await ui.getByText(/当前版本还没有歌词/).waitFor();
  await p.getByLabel("分析版本").selectOption("demo");
  await ui.locator(".learnMap button").first().click();
  await click("已理解");
  await click("能脱稿");
  assert.equal(await btn("能脱稿").getAttribute("aria-pressed"), "true");
  for (const [width, height] of [
    [390, 844],
    [320, 640],
    [844, 390],
    [1366, 768],
  ]) {
    await p.setViewportSize({ width, height });
    await p.waitForTimeout(180);
    assert(
      await ui.evaluate(
        (d) =>
          d.scrollWidth <= d.clientWidth + 1 &&
          document.body.scrollWidth <= innerWidth,
      ),
      width + " modal overflow",
    );
    if (width === 390) await shot("mobile");
  }
  await click("练唱本句");
  await click("播放");
  await p.waitForTimeout(1400);
  await click("暂停");
  await p.waitForTimeout(400);
  await click("我的曲库");
  await open();
  await ui.locator(".learnMap button").first().click();
  assert.equal(await btn("已理解").getAttribute("aria-pressed"), "true");
  await click("精读本句");
  await p.locator(".learningRoom").waitFor();
  await click("练习手帐");
  const download = p.waitForEvent("download");
  await click("导出备份");
  const backup = JSON.parse(
    await readFile(await (await download).path(), "utf8"),
  );
  validate(backup);
  const saved = backup.songs.find((s) => s.id === song.id).versions[0];
  assert(saved.lines[0].memorized && saved.lines[0].understood);
  const elapsed = saved.practiceMs[day] - v.practiceMs[day];
  assert(elapsed > 550 && elapsed < 4000, elapsed + "ms");
  await p.reload();
  await click("我的曲库");
  await open();
  await ui.locator(".learnMap button").first().click();
  assert.equal(await btn("能脱稿").getAttribute("aria-pressed"), "true");
  assert.deepEqual(errors, []);
  console.log(
    "PASS version isolation, mastery, weekly trend, difficult lyrics, heatmap, history, timing, reload and backup",
  );
} finally {
  await browser.close();
}
