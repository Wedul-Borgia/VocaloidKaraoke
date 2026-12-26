import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ reducedMotion: "reduce" });
  p.setDefaultTimeout(5000);
  const errors = [];
  p.on("pageerror", (error) => errors.push(error));
  const button = (name) => p.getByRole("button", { name, exact: true });
  const click = (name) => button(name).first().click();
  const focused = (el) =>
    el.evaluate((node) => node === document.activeElement);
  const pressed = async (name) =>
    assert.equal(await button(name).getAttribute("aria-pressed"), "true", name);
  await p.goto("http://127.0.0.1:5173/");
  await click("我的曲库");
  const search = p.getByLabel("搜索曲库");
  await search.fill("不存在的曲名");
  await p.getByText("没有匹配的歌曲").waitFor();
  await click("清空关键词");
  assert(await focused(search));
  await search.fill("xyz");
  await search.press("Escape");
  assert.equal(await search.inputValue(), "");
  await p.getByLabel("掌握状态").selectOption({ label: "能独唱" });
  await click("清除筛选");
  assert.equal(await p.locator(".panel .song").count(), 1);
  await p.getByLabel("曲库排序").selectOption({ label: "歌名排序" });
  await click("添加歌曲");
  const modal = p.getByRole("dialog", { name: "添加歌曲" });
  await modal.getByLabel("歌名", { exact: true }).fill("草稿");
  await p.mouse.click(2, 2);
  assert.equal(await modal.locator("[name=name]").inputValue(), "草稿");
  await p.keyboard.press("Escape");
  await modal.waitFor({ state: "hidden" });
  assert(await focused(button("添加歌曲")));
  await p.getByLabel("导入曲库").setInputFiles({
    name: "invalid.json",
    mimeType: "application/json",
    buffer: Buffer.from("{}"),
  });
  await p.getByRole("dialog", { name: "导入失败" }).waitFor();
  await p.mouse.click(2, 2);
  await p.locator("dialog[open]").waitFor({ state: "hidden" });
  await click("练习手帐");
  await button("全部记录").press("ArrowRight");
  await pressed("待复习");
  await p.keyboard.press("End");
  await pressed("我的翻唱");
  await click("我的曲库");
  assert.equal(await p.getByLabel("曲库排序").inputValue(), "歌名排序");
  await p.locator(".panel .song").first().click();
  await click("歌曲管理");
  await p.mouse.click(2, 2);
  await p.locator("dialog[open]").waitFor({ state: "hidden" });
  await button("练歌模式").press("ArrowRight");
  await pressed("学习模式");
  await button("编辑精读").waitFor();
  await button("学习模式").press("ArrowRight");
  await pressed("编辑模式");
  await p.getByLabel("搜索歌词或读音").fill("空");
  for (const width of [320, 390, 768, 1280]) {
    await p.setViewportSize({ width, height: 660 });
    assert(
      await p.evaluate(() => document.body.scrollWidth <= innerWidth),
      width,
    );
  }
  assert.deepEqual(errors, []);
  console.log(
    "PASS search, filter reset, modals, keyboard controls and layout",
  );
} finally {
  await browser.close();
}
