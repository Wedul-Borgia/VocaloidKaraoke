import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(6000);
  await page.goto("http://127.0.0.1:5173/");
  const nav = page.getByRole("navigation");
  for (const width of [1920, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 680 });
    for (const title of ["我的曲库", "练习手帐", "生词本", "首页", "练习室"]) {
      if (title === "练习室") {
        await page
          .getByRole("button", { name: /开始练习|继续练习/ })
          .first()
          .click();
        await page.locator(".practice").waitFor();
      } else {
        await nav.getByText(title, { exact: true }).click();
        assert.equal(await nav.locator("[aria-current]").innerText(), title);
      }
      const [bar, main] = await Promise.all([
        page.locator(".bar").boundingBox(),
        page.locator("main").boundingBox(),
      ]);
      assert.equal(bar.x, main.x);
      assert.equal(bar.width, main.width);
      assert(
        Math.abs(
          main.width - Math.min(1580, width * (width <= 760 ? 0.92 : 0.94)),
        ) < 1,
      );
      assert.equal(await page.evaluate(() => window.scrollY), 0);
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      assert.equal((await page.locator("header").boundingBox()).y, 0);
      assert(
        await page.evaluate(() => document.body.scrollWidth <= innerWidth),
        title + " " + width,
      );
    }
  }
  console.log("PASS shared navigation, widths, sticky header and scroll reset");
} finally {
  await browser.close();
}
