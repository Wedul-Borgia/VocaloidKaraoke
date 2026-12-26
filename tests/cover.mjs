import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  p.setDefaultTimeout(12000);
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await p.goto("http://127.0.0.1:5173/");
  await click("我的曲库");
  await click("添加歌曲");
  await p
    .locator("input[name=url]")
    .fill("https://www.bilibili.com/video/BV1GJ411x7h7");
  await p.locator("input[name=name]").fill("封面测试");
  await click("保存");
  await click("曲库");
  await click("补齐封面 · 1");
  const img = p.locator(".song .cover img").first();
  await img.waitFor();
  const data = await img.getAttribute("src");
  assert.match(data, /^data:image\/jpeg/);
  await p.reload();
  await p.locator("nav").getByText("我的曲库").click();
  await img.waitFor();
  assert.equal(await img.getAttribute("src"), data);
  await img.click();
  await click("歌曲管理");
  await click("编辑歌曲");
  await click("移除");
  await p
    .locator(".coverPicker input[type=file]")
    .setInputFiles({
      name: "pic.jpg",
      mimeType: "image/jpeg",
      buffer: Buffer.from(data.split(",")[1], "base64"),
    });
  await p.locator(".coverPicker img").waitFor();
  await click("保存");
  await click("曲库");
  await img.waitFor();
  console.log("PASS cover retrieval, persistence and local image");
} finally {
  await b.close();
}
