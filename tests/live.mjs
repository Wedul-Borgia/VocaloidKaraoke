import { chromium } from "playwright-core";
const b = await chromium.launch({ channel: "chrome", headless: true });
try {
  await Promise.allSettled(
    [
      "https://www.bilibili.com/video/BV1B7411m7LV",
      "https://youtu.be/M7lc1UVf-VE",
    ].map(async (url) => {
      const page = await b.newPage();
      page.setDefaultTimeout(16000);
      page.on("response", (r) => {
        if (/player.html|iframe_api|youtube.com\/embed/.test(r.url()))
          console.log(r.status(), new URL(r.url()).pathname);
      });
      page.on("requestfailed", (r) => {
        if (/player.html|iframe_api|youtube.com\/embed/.test(r.url()))
          console.log(r.failure());
      });
      await page.goto("http://127.0.0.1:5173/");
      await page
        .getByRole("navigation")
        .getByText("我的曲库", { exact: true })
        .click();
      await page.getByText("添加歌曲", { exact: true }).click();
      await page.locator("[name=url]").fill(url);
      await page.locator("[name=name]").fill("示例");
      await page.getByText("保存", { exact: true }).click();
      await page.locator(".screen button").click();
      try {
        await page
          .frameLocator("iframe")
          .locator("video")
          .first()
          .waitFor({ state: "attached" });
        console.log(url, "video element loaded");
      } catch {
        console.log(url, "no video element");
      }
      if (url.includes("youtu")) {
        await page.locator(".stage .primary").click();
        await page.waitForFunction(
          () => document.querySelector(".timeline input")?.value > 300,
        );
        await page.getByRole("button", { name: "编辑模式" }).click();
        await page.getByRole("button", { name: "新增首句" }).click();
        await page.locator("[name=jp]").fill("テスト");
        await page.locator("[name=a]").fill("00:01");
        await page.locator("[name=b]").fill("00:04");
        await page.getByText("保存新句", { exact: true }).click();
        await page.getByRole("button", { name: "练歌模式" }).click();
        await page.getByText("循环", { exact: true }).click();
        if ((await page.locator(".stage .primary").innerText()) === "播放")
          await page.locator(".stage .primary").click();
        await page.waitForFunction(() => {
          const n = +document.querySelector(".timeline input").value;
          if (window.prev > 3500 && n < 2200)
            window.loops = (window.loops || 0) + 1;
          window.prev = n;
          return window.loops >= 3;
        });
        console.log("YouTube: three loops passed");
      } else {
        const video = page.frameLocator("iframe").locator("video").first();
        await video.evaluate((el) => {
          el.muted = true;
          el.play().catch(() => {});
        });
        const frame = page
          .frames()
          .find((f) => f.url().startsWith("https://player.bilibili.com/"));
        await frame.waitForFunction(
          () => document.querySelector("video")?.currentTime > 0,
          undefined,
          { timeout: 30000 },
        );
        const seconds = await video.evaluate((el) => el.currentTime);
        if (seconds <= 0) throw Error("Bilibili playback failed");
        console.log("Bili time", seconds);
      }
    }),
  ).then((results) => {
    for (const r of results) if (r.status === "rejected") throw r.reason;
  });
} finally {
  await b.close();
}
