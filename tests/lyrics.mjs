import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseTimed } from "../lyrics.ts";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  p.setDefaultTimeout(15000);
  p.on("pageerror", (e) => console.error(e));
  await p.goto(process.env.TEST_URL || "http://127.0.0.1:5173/");
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await click("开始练习");
  if (process.argv.includes("--live")) {
    p.on("requestfailed", (r) => console.log(r.failure()));
    await click("查找歌词");
    await p.getByLabel("歌词来源").selectOption("LRCLIB");
    await p.getByLabel("歌名或歌手").fill("千本桜");
    await click("搜索");
    await p
      .locator(".results button, [role=status]")
      .first()
      .waitFor({ timeout: 20000 });
    console.log(await p.locator("[role=status]").allTextContents());
    console.log("Results", await p.locator(".results button").count());
    await p.locator(".results button").first().click();
    console.log("Preview lines", await p.locator(".results button").count());
  } else {
    await p.route("https://lrclib.net/api/search**", (route) =>
      route.fulfill({
        json: [
          {
            id: 1,
            trackName: "テスト",
            artistName: "sample",
            duration: 15,
            syncedLyrics: "[00:01.50]日本語",
          },
        ],
      }),
    );
    await click("查找歌词");
    await p.getByLabel("歌词来源").selectOption("LRCLIB");
    await click("搜索");
    await p.locator(".results button").first().click();
    assert.equal(await p.locator(".results button").count(), 1);
    await click("生成 LRC");
    await p.getByLabel("歌词文本").fill("あ\nい\nう");
    await p.getByLabel("结束时间").fill("00:12");
    await click("生成预览");
    await p.getByLabel("偏移秒数").fill("1");
    await p.locator(".results button").nth(1).click();
    const [file] = await Promise.all([
      p.waitForEvent("download"),
      click("下载 LRC"),
    ]);
    const data = await readFile(await file.path(), "utf8");
    assert.deepEqual(
      parseTimed(data).map((x) => [x.a, x.b]),
      [
        [1000, 5000],
        [5000, 9000],
        [9000, 13000],
      ],
    );
    assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
    await click("加入当前版本");
    assert.equal(await p.locator(".list button").count(), 5);
    await p.getByText(/已加入 2 句歌词/).waitFor();
    await p.reload();
    await click("继续练习");
    assert.equal(await p.locator(".list button").count(), 5);
    await p
      .locator(".lyricTool input[type=file]")
      .setInputFiles(await file.path());
    await p.locator(".results button").first().waitFor();
    assert(await p.getByRole("button", { name: "加入当前版本" }).isDisabled());
    console.log(
      "PASS search, generation, download, merge, refresh, duplicate protection",
    );
  }
} finally {
  await browser.close();
}
