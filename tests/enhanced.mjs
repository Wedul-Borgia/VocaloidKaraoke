import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  p.setDefaultTimeout(20000);
  const live = process.argv.includes("--live");
  if (!live)
    await p.route("**/api/lyrics/netease**", (r) =>
      r.fulfill({
        json: [
          {
            id: 1,
            trackName: "テスト",
            artistName: "sample",
            duration: 15,
            syncedLyrics: "[00:01]雨だ",
          },
          {
            id: 2,
            trackName: "テスト",
            artistName: "sample",
            duration: 15,
            yrc: "[1000,2500](1000,1200,0)雨(2200,1300,0)だ",
            wordTranslation: "[00:01]下雨了",
          },
        ],
      }),
    );
  await p.goto("http://127.0.0.1:5173/");
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await click("开始练习");
  await click("查找歌词");
  await p.getByLabel("歌词来源").selectOption("网易云音乐");
  await p.getByLabel("歌名或歌手").fill("千本桜");
  await click("搜索");
  const matches = p.locator(".lyricMatch");
  await matches.first().waitFor();
  console.log("matches", await matches.count());
  await click("仅增强 LRC");
  await click("有中文");
  console.log("enhanced + translated", await matches.count());
  assert((await matches.count()) > 0);
  assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  await matches.first().click();
  await p.locator(".results .grow small").first().waitFor();
  for (const name of ["下载 LRC", "下载中文 LRC"]) {
    const [file] = await Promise.all([p.waitForEvent("download"), click(name)]);
    const text = await readFile(await file.path(), "utf8");
    assert.ok(text.length);
    assert.equal(/<\d+:\d+\.\d+>/.test(text), name === "下载 LRC");
  }
  if (!live) {
    await click("加入当前版本");
    await p.getByText(/已加入 1 句/).waitFor();
    await p.reload();
    await click("继续练习");
    await p.locator(".list button").first().click();
    await click("播放器设置");
    await click("中文");
    await p.locator(".lyrics").getByText("下雨了").waitFor();
  }
  console.log("PASS");
} finally {
  await b.close();
}
