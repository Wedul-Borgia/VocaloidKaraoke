import { chromium } from "playwright-core";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = async () => {
    const p = await browser.newPage();
    p.setDefaultTimeout(6000);
    await p.goto("http://127.0.0.1:5173/");
    await p.getByText("开始练习").first().waitFor();
    return p;
  };
  const click = (p, name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const p = await page();
  await click(p, "我的曲库");
  await click(p, "添加歌曲");
  await p
    .locator("[name=url]")
    .fill("https://www.bilibili.com/video/BV1B7411m7LV");
  await p.locator("[name=name]").fill("校准测试");
  await click(p, "保存");
  await p.locator(".lyricTool input[type=file]").setInputFiles({
    name: "test.lrc",
    mimeType: "text/plain",
    buffer: Buffer.from("[00:03]二人\n[00:08]明日\n[00:12]"),
  });
  await click(p, "加入当前版本");
  await p.locator(".list button").first().waitFor();
  await p.evaluate(() =>
    localStorage.setItem("uta:lyricLead:BV1B7411m7LV:1", "800"),
  );
  await p.reload();
  await click(p, "继续练习");
  await p.getByRole("button", { name: "播放器设置" }).click();
  const lead = (p) => p.getByLabel("歌词提前毫秒").inputValue();
  assert.equal(await lead(p), "800");
  async function download(p, button) {
    const wait = p.waitForEvent("download");
    await click(p, button);
    return readFile(await (await wait).path());
  }
  assert.equal(await p.locator(".syncAdjust").getByText(/导出/).count(), 0);
  await click(p, "练习手帐");
  const buf = await download(p, "导出备份");
  await click(p, "首页");
  await click(p, "继续练习");
  await p.getByRole("button", { name: "播放器设置" }).click();
  const backup = JSON.parse(buf);
  const v = backup.songs.find((s) => s.name === "校准测试").versions[0];
  assert.equal(v.lyricLeadMs, 800);
  assert.equal(v.lines[0].a, 3000);
  await click(p, "应用到当前歌词");
  await p.getByText(/已更新 2 句/).waitFor();
  assert.equal(await lead(p), "0");
  assert(await p.getByRole("button", { name: "应用到当前歌词" }).isDisabled());
  await click(p, "撤销应用");
  await p.getByText(/已恢复原歌词时间/).waitFor();
  assert.equal(await lead(p), "800");
  await click(p, "播放器设置");
  await click(p, "学习模式");
  await click(p, "播放器设置");
  await click(p, "延后 100 ms");
  await p.getByText("校准已保存", { exact: true }).waitFor();
  assert.equal(await lead(p), "700");
  await click(p, "应用到当前歌词");
  await p.getByText(/已更新 2 句/).waitFor();
  assert.equal(await lead(p), "0");
  await click(p, "撤销应用");
  await p.getByText(/已恢复原歌词时间/).waitFor();
  assert.equal(await lead(p), "700");
  await click(p, "提前 100 ms");
  await click(p, "应用到当前歌词");
  await p.getByText(/已更新 2 句/).waitFor();
  await p.reload();
  await click(p, "继续练习");
  await p.getByRole("button", { name: "播放器设置" }).click();
  assert.equal(await lead(p), "0");
  await click(p, "编辑模式");
  await p.locator(".cueList time").first().waitFor();
  assert.deepEqual(await p.locator(".cueList time").allInnerTexts(), [
    "00:02.200",
    "00:07.200",
  ]);
  const q = await page();
  await q.evaluate(() =>
    localStorage.setItem("uta:lyricLead:BV1B7411m7LV:1", "-500"),
  );
  await click(q, "练习手帐");
  await q.locator('input[accept=".json"]').setInputFiles({
    name: "song.json",
    mimeType: "application/json",
    buffer: buf,
  });
  await click(q, "只加新歌");
  await q.getByText("曲库已导入", { exact: true }).waitFor();
  await q.reload();
  await click(q, "继续练习");
  await q.getByRole("button", { name: "播放器设置" }).click();
  assert.equal(await lead(q), "800");
  await click(q, "重置校准");
  await click(q, "延后 100 ms");
  await q.getByText("校准已保存", { exact: true }).waitFor();
  await click(q, "练习手帐");
  const all = JSON.parse(await download(q, "导出备份"));
  assert.equal(
    all.songs.find((s) => s.name === "校准测试").versions[0].lyricLeadMs,
    -100,
  );
  console.log(
    "PASS legacy calibration, apply and undo, fresh browser import, reset, negative offset and full backup",
  );
} finally {
  await browser.close();
}
