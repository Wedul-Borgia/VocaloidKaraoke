import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { sample } from "../src/domain/model.ts";

const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1366, height: 800 } });
  p.setDefaultTimeout(8500);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  const tab = (name) =>
    p.locator(".collectionTabs button").filter({ hasText: name }).click();
  const entries = p.locator(".songEntry");
  await p.goto("http://127.0.0.1:5173/");
  await click("精读本句");
  await p.locator(".sentenceTokens").filter({ hasText: "駅" }).waitFor();
  await click("首页");

  const names = [
    "夜風の手紙",
    "星を結んで",
    "雨上がりの街",
    "静かな青",
    "藍色のスケッチ",
    "小さな星のワルツ",
    "遠い日の君へ",
  ];
  const songs = names.map((name, i) => {
    const s = sample();
    s.name = name;
    s.id = "fixture" + i;
    s.state = ["练习中", "能独唱", "想学", "能跟唱"][i % 4];
    s.author = "風見";
    s.singer = "灯";
    s.alias = "星空 ＳＫＹ " + i;
    const v = s.versions[0],
      id = "1234567890" + i;
    v.visited = 900 - i;
    v.pos = 6800;
    v.key = "yt:" + id;
    v.url = "https://youtu.be/" + id;
    v.label = "原唱";
    if (i % 3 === 0) {
      v.lines[1].grade = "还会卡";
      v.lines[1].date = 970 - i;
    }
    if (i % 2 === 0) {
      v.lines[0].grade = "已唱顺";
      v.lines[0].date = 700;
    }
    if (i === 1) {
      v.lines[2].grade = "能跟唱";
      v.lines[2].date = 800;
    }
    if (i === 2 || i === 5) v.lines = [];
    if (!i)
      s.versions.push({
        ...v,
        key: "yt:98765432101",
        url: "https://youtu.be/98765432101",
        label: "伴奏 -2",
        visited: 1000,
        pos: 2400,
        lines: [],
      });
    return s;
  });
  await click("我的曲库");
  await p.getByLabel("导入曲库").setInputFiles({
    name: "fixtures.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ version: 1, songs })),
  });
  await click("只加新歌");
  await p.locator(".catalogList .song").nth(7).waitFor();
  await click("首页");
  assert.equal(await p.locator(".hero h1").innerText(), songs[0].name);
  assert.match(await p.locator(".heroExcerpt").innerText(), /夕焼/);
  assert.match(
    await p.locator(".recentList .songVersion").first().innerText(),
    /合成伴奏/,
  );
  assert.match(
    await p.locator(".recentList .songVersion").nth(1).innerText(),
    /伴奏 -2/,
  );
  await click("查看全部");
  await tab("待复习");
  assert.equal(await entries.count(), 4);
  assert.equal(
    await entries.first().locator(".songVersion").innerText(),
    "原唱00:05",
  );
  await tab("缺歌词");
  assert.equal(await entries.count(), 3);
  await tab("多版本");
  assert.equal(await entries.count(), 1);
  const search = p.getByLabel("搜索曲库");
  await search.fill("sky 原唱");
  assert.match(await entries.first().innerText(), /原唱/);
  await click("管理 夜風の手紙");
  const modal = p.getByRole("dialog", { name: "曲库歌曲管理" });
  assert.equal(await modal.locator(".libraryVersion").count(), 2);
  await modal.getByLabel("整曲状态").selectOption("能独唱");
  await modal
    .locator(".libraryVersion")
    .filter({ hasText: "原唱" })
    .getByRole("button", { name: "编辑信息" })
    .click();
  await p.locator("[name=label]").fill("原唱 +1");
  await click("保存");
  assert.match(await entries.first().innerText(), /原唱 \+1/);
  await click("清除筛选");
  await click("封面视图");
  await p.reload();
  await click("我的曲库");
  await p.locator(".albumGrid .songEntry").nth(7).waitFor();
  await search.fill("原唱 +1");
  assert.equal(await entries.count(), 1);
  assert.equal(
    await entries.first().locator(".songState").innerText(),
    "能独唱",
  );
  await click("清除筛选");
  for (const view of ["封面视图", "列表视图"]) {
    await click(view);
    for (const width of [1440, 768, 390, 320]) {
      await p.setViewportSize({ width, height: 820 });
      assert(
        await p.evaluate(() => document.body.scrollWidth <= innerWidth),
        view + width,
      );
      assert(
        await entries.evaluateAll((nodes) =>
          nodes.every((el) => el.scrollWidth <= el.clientWidth + 1),
        ),
        view + width,
      );
    }
  }
  await tab("缺歌词");
  await click("首页");
  await click("查看全部");
  assert.equal(await entries.count(), 8);
  await click("管理 夜風の手紙");
  await click("添加视频版本");
  await p.locator("input[name=url]").fill("https://youtu.be/01234567890");
  await p.locator("input[name=label]").fill("试唱");
  await click("保存");
  await p.locator(".roomTop").waitFor();
  await click("曲库");
  await p.reload();
  await click("我的曲库");
  await click("管理 夜風の手紙");
  assert.equal(await modal.locator(".libraryVersion").count(), 3);
  await click("关闭歌曲管理");
  await click("精读 夕暮れの駅 · 合成伴奏");
  await p.locator(".sentenceTokens").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "PASS 首页复习与续播、版本筛选、曲库编辑、视图、自评状态持久化与手机布局",
  );
} finally {
  await browser.close();
}
