import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage();
  p.setDefaultTimeout(6000);
  const script = await readFile("bili-sync/sync.js", "utf8");
  await p.route("http://127.0.0.1:5173/test-clock", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: `<script>
window.events=[];
onmessage=e=>events.push(e.data);
</script><iframe src="https://player.bilibili.com/player.html"></iframe>`,
    }),
  );
  await p.route("https://player.bilibili.com/**", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: `<video muted></video><span class="bpx-player-ctrl-time-current">00:01</span><script>
${script}
const v=document.querySelector("video");
const data=new Uint8Array(44+16000*20),d=new DataView(data.buffer);
for(const [offset,label] of [[0,"RIFF"],[8,"WAVEfmt "],[36,"data"]])data.set(new TextEncoder().encode(label),offset);
for(const [offset,n] of [[4,data.length-8],[16,16],[24,8000],[28,16000],[40,data.length-44]])d.setUint32(offset,n,true);
for(const [offset,n] of [[20,1],[22,1],[32,2],[34,16]])d.setUint16(offset,n,true);
v.src=URL.createObjectURL(new Blob([data],{type:"audio/wav"}));
</script>`,
    }),
  );
  await p.goto("http://127.0.0.1:5173/test-clock");
  const control = (action, ms) =>
    p.evaluate(
      ({ action, ms }) =>
        frames[0].postMessage(
          { channel: "uta-control", action, ms },
          "https://player.bilibili.com",
        ),
      { action, ms },
    );
  await control("playAt", 12000);
  await p.waitForFunction(() => events.at(-1)?.ms > 12300);
  await control("pause");
  await p.waitForFunction(() => events.at(-1)?.paused);
  const actual = () =>
    p
      .frameLocator("iframe")
      .locator("video")
      .evaluate((v) => Math.round(v.currentTime * 1000));
  assert.equal(await actual(), await p.evaluate(() => events.at(-1).ms));
  await control("cue", 13020);
  await p.waitForFunction(() => events.at(-1)?.ms === 13020);
  assert.equal(await actual(), 13020);
  await control("cue", 0);
  await p.waitForFunction(() => events.at(-1)?.ms === 0 && events.at(-1)?.paused);
  await p.frameLocator("iframe").getByText("00:00",{exact:true}).waitFor();
  assert.equal(await actual(), 0);
  console.log("PASS extension media clock, pause and seek");
} finally {
  await browser.close();
}
