import { chromium } from "playwright-core";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  p.setDefaultTimeout(5000);
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await p.goto("http://127.0.0.1:5173/");
  await click("我的曲库");
  assert.equal(await p.locator("header").getByText("添加歌曲").count(), 0);
  await p.screenshot({ path: ".test-library.png" });
  async function snapshot() {
    const [file] = await Promise.all([
      p.waitForEvent("download"),
      click("导出曲库"),
    ]);
    return JSON.parse(await readFile(await file.path(), "utf8"));
  }
  const {
    songs: [demo],
  } = await snapshot();
  const upload = (songs) =>
    p.locator(".libraryActions input[type=file]").setInputFiles({
      name: "library.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ version: 1, songs })),
    });
  const song = {
    ...demo,
    id: "test",
    name: "新歌",
    versions: [
      {
        ...demo.versions[0],
        url: "https://youtu.be/12345678901",
        key: "yt:12345678901",
      },
    ],
  };
  await upload([{ ...demo, name: "旧歌改名" }, song]);
  await p.getByText(/新增 1 首，冲突 1 首/).waitFor();
  await click("只加新歌");
  assert.deepEqual(
    (await snapshot()).songs.map((s) => s.name),
    [demo.name, "新歌"],
  );
  await upload([
    { ...song, id: "other", name: "重复视频" },
    { ...demo, name: "新名称" },
  ]);
  await p.getByText(/将跳过整首/).waitFor();
  await click("导入并覆盖冲突");
  await p.reload();
  await click("我的曲库");
  assert.deepEqual(
    (await snapshot()).songs.map((s) => s.name),
    ["新歌", "新名称"],
  );
  const timeline = {
    ...demo,
    versions: [
      {
        ...demo.versions[0],
        lines: demo.versions[0].lines.map((l, i) => ({
          ...l,
          a: [1000, 6000, 14000][i],
          b: [5000, 8000, 15000][i],
        })),
      },
    ],
  };
  await upload([timeline]);
  await click("导入并覆盖冲突");
  await p.locator(".song").filter({ hasText: demo.name }).first().click();
  await click("全屏播放");
  await p.locator(".ktvSlot").first().waitFor();
  assert.equal(await p.locator(".ktvRest").count(), 0);
  const seek = (ms) =>
    p.locator("audio").evaluate((el, t) => (el.currentTime = t), ms);
  await seek(5.2);
  await p.locator(".ktvSlot.upcoming").filter({ hasText: "夕" }).waitFor();
  assert.equal(await p.locator(".ktvRest").count(), 0);
  await seek(8.2);
  await p.locator(".ktvRest").filter({ hasText: "间奏" }).waitFor();
  const cueSize = () =>
    p.locator(".ktvRest").evaluate((cue) => {
      const hint = getComputedStyle(cue);
      const line = getComputedStyle(document.querySelector(".ktvText"));
      return {
        ratio: parseFloat(hint.fontSize) / parseFloat(line.fontSize),
        outline: hint.filter === line.filter,
        weight: hint.fontWeight === line.fontWeight,
        border: hint.borderWidth,
      };
    });
  const style = await cueSize();
  assert(
    style.ratio >= 0.9 &&
      style.ratio <= 1 &&
      style.outline &&
      style.weight &&
      style.border === "0px",
  );
  await seek(11.2);
  await p.getByText("3 秒后起唱").waitFor();
  await p.screenshot({ path: ".test-count.png" });
  assert.deepEqual(await cueSize(), style);
  await seek(13.2);
  await p.getByText("准备起唱").waitFor();
  console.log(
    "PASS library export, import, duplicate and overwrite, short gaps and KTV countdown",
  );
} finally {
  await b.close();
}
