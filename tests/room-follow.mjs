import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage({
    viewport: { width: 1366, height: 768 },
    deviceScaleFactor: 0.75,
  });
  p.setDefaultTimeout(7000);
  await p.route("**/api/storage", (r) =>
    r.fulfill({ json: { active: false } }),
  );
  await p.goto("http://127.0.0.1:5173/");
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await click("开始练习");
  await p.locator(".followBar").waitFor();
  for (const width of [1366, 390]) {
    await p.setViewportSize({ width, height: width === 390 ? 844 : 768 });
    await p.waitForTimeout(450);
    const range = p.getByLabel("播放进度", { exact: true });
    assert.ok((await range.boundingBox()).height >= (width === 390 ? 40 : 26));
    assert.ok(
      await range.evaluate((el) =>
        el.style.getPropertyValue("--cues").includes("gradient"),
      ),
    );
    assert.ok(
      await p
        .locator(".playbackButtons")
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
    await p.screenshot({ path: ".test-room-" + width + ".png" });
  }
  await click("播放");
  await p.waitForFunction(
    () => document.querySelector("audio").currentTime > 0.15,
  );
  await click("暂停");
  await click("跟随播放");
  await p.getByText(/手动浏览/).waitFor();
  await click("恢复跟随");
  await click("下一句");
  await p.locator(".list .active").filter({ hasText: "夕焼" }).waitFor();
  console.log(
    "PASS room controls, playback, lyric navigation and responsive timeline",
  );
} finally {
  await b.close();
}
