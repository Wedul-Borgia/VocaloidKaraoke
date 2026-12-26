import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolveObjectURL } from "node:buffer";
import { melody } from "../src/features/player/audio.ts";
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage();
  p.setDefaultTimeout(9000);
  const url = melody(),
    audio = Buffer.from(await resolveObjectURL(url).arrayBuffer());
  URL.revokeObjectURL(url);
  const script = await readFile("bili-sync/audio.js", "utf8");
  let requests = 0;
  await p.route("https://mock.bilivideo.com/**", (r) => {
    const full = r.request().headers().range === "bytes=0-";
    if (full) requests++;
    return r.fulfill({
      headers: { "Access-Control-Allow-Origin": "*" },
      body: full ? audio : audio.subarray(0, 20),
    });
  });
  await p.route("https://player.bilibili.com/**", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: `<video></video><script>
${script}
const v=document.querySelector("video")
Object.defineProperty(v,"duration",{value:15})
fetch("https://mock.bilivideo.com/123-1-30216.m4s").then(()=>{
window.duration=20
window.update=()=>parent.postMessage({channel:"uta-progress",ms:0,duration:duration*1000,paused:true,controls:2,rate:1,directAudio:true},"*")
setInterval(update,100)
})
</script>`,
    }),
  );
  await p.goto("http://127.0.0.1:5173/");
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await click("我的曲库");
  await click("添加歌曲");
  await p
    .locator("[name=url]")
    .fill("https://www.bilibili.com/video/BV1B7411m7LV");
  await p.locator("[name=name]").fill("v1.5");
  await click("保存");
  await p.locator(".lyricTool input[type=file]").setInputFiles({
    name: "test.lrc",
    mimeType: "text/plain",
    buffer: Buffer.from(
      "[00:00.15]二人\n[00:05.15]明日\n[00:10.15]空\n[00:15]",
    ),
  });
  await click("加入当前版本");
  await click("加载并播放 B 站视频");
  await p.getByText(/已同步 B 站进度/).waitFor({ state: "attached" });
  await click("编辑模式");
  await click("智能对齐");
  await click("直读 B 站音轨并分析");
  await p.getByText(/音轨时长与当前视频不符/).waitFor();
  await p
    .frameLocator("iframe")
    .locator("video")
    .evaluate(() => {
      window.duration = 15;
      window.update();
    });
  await p.waitForFunction(
    () => document.querySelector('[aria-label="播放进度"]').max === "15000",
  );
  await click("直读 B 站音轨并分析");
  await p.locator(".alignList").waitFor();
  await click("全选");
  await click("应用对齐");
  await p.getByText("已保存", { exact: true }).waitFor();
  assert.equal(await p.locator(".audioTrack canvas").count(), 0);
  assert.equal(
    await p.locator(".cueList time").first().innerText(),
    "00:00.000",
  );
  await click("智能对齐");
  await p.getByText("直读 B 站音轨并分析").waitFor();
  await p.reload();
  await click("继续练习");
  await click("编辑模式");
  assert.equal(
    await p.locator(".cueList time").first().innerText(),
    "00:00.000",
  );
  assert.equal(await p.locator(".audioTrack canvas").count(), 0);
  assert.equal(requests, 2);
  console.log(
    "PASS direct track, duration mismatch, automatic analysis, apply and release",
  );
} finally {
  await b.close();
}
