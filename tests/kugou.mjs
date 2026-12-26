import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  p.setDefaultTimeout(20000);
  const live = process.argv.includes("--live");
  const requests = [];
  const route = /\/api\/(?:lyrics\/(kugou|netease)|search)\?/;
  p.on("request", (r) => {
    const m = r.url().match(route);
    if (m) requests.push(m[1] || "LRCLIB");
  });
  if (!live)
    await p.route(route, (r) => {
      const kg = r.request().url().includes("kugou");
      return r.fulfill({
        json: [
          {
            id: 1,
            trackName: "テスト",
            artistName: "abc",
            duration: 15,
            ...(kg
              ? {
                  krc: "[1200,2600]<0,650,0>空<650,1950,0>へ",
                  translatedRows: ["向天空"],
                }
              : { syncedLyrics: "[00:01]空へ" }),
          },
        ],
      });
    });
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const source = p.getByLabel("歌词来源");
  const matches = p.locator(".lyricMatch");
  await p.goto("http://127.0.0.1:5173/");
  await click("开始练习");
  await click("查找歌词");
  assert.deepEqual(await source.locator("option").allTextContents(), [
    "网易云音乐",
    "酷狗音乐",
    "LRCLIB",
  ]);
  assert.equal(await source.inputValue(), "网易云音乐");
  await p.getByLabel("歌名或歌手").fill("嘘 シド");
  const cases = live
    ? []
    : [
        ["网易云音乐", "netease"],
        ["LRCLIB", "LRCLIB"],
      ];
  for (const [name, path] of [...cases, ["酷狗音乐", "kugou"]]) {
    await source.selectOption(name);
    assert.equal(requests.length, 0);
    await click("搜索");
    await matches.first().waitFor();
    assert.deepEqual(requests.splice(0), [path]);
  }
  await click("仅增强 LRC");
  await click("有中文");
  assert((await matches.count()) > 0);
  assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  console.log("Kugou enhanced + translated:", await matches.count());
  await matches.first().click();
  await p.locator(".results .grow small").first().waitFor();
  for (const name of ["下载 LRC", "下载中文 LRC"]) {
    const [file] = await Promise.all([p.waitForEvent("download"), click(name)]);
    const text = await readFile(await file.path(), "utf8");
    assert(text.length > 0);
    assert.equal(/<\d+:\d+\.\d+>/.test(text), name === "下载 LRC");
  }
  if (!live) {
    await click("加入当前版本");
    await p.getByText(/已加入 1 句/).waitFor();
  }
  await p.reload();
  await click("继续练习");
  await click("查找歌词");
  assert.equal(await source.inputValue(), "酷狗音乐");
  if (!live) {
    await p.locator(".list button").first().click();
    await click("播放器设置");
    await click("中文");
    await p.locator(".lyrics").getByText("向天空").waitFor();
    await p.route("**/api/lyrics/kugou**", (r) =>
      r.fulfill({ status: 502, json: {} }),
    );
    await click("搜索");
    await p.getByText(/酷狗音乐 暂不可用/).waitFor();
    assert.deepEqual(requests, ["kugou"]);
  }
  console.log("PASS source isolation, filters, download and persistence");
} finally {
  await browser.close();
}
