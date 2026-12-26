import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 850 },
  });
  page.setDefaultTimeout(6500);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let api = 0;
  await page.route("**/api/study", (route) => {
    api++;
    return route.abort();
  });
  const dialog = page.getByRole("dialog", { name: "设置", exact: true });
  const alert = page.getByRole("alertdialog");
  const button = (name, root = page) =>
    root.getByRole("button", { name, exact: true });
  const click = (name, root = page) => button(name, root).click();
  const esc = () => page.keyboard.press("Escape");
  const snap = (name) =>
    page.screenshot({
      path: ".test-v119-" + name + ".png",
      animations: "disabled",
    });
  const focused = (el) => el.evaluate((e) => e === document.activeElement);
  const fits = async (el) => {
    await el.waitFor();
    assert(
      await el.evaluate((e) => {
        const r = e.getBoundingClientRect();
        return (
          e.scrollWidth <= e.clientWidth + 1 &&
          r.left >= -1 &&
          r.right <= innerWidth + 1 &&
          r.bottom <= innerHeight + 1
        );
      }),
    );
  };
  await page.goto(process.env.TEST_URL || "http://127.0.0.1:5173/");
  await click("设置");
  await fits(dialog);
  await snap("settings");
  const input = dialog.getByLabel("DeepSeek API Key");
  await input.fill("mock-test");
  await click("显示密钥");
  assert.equal(await input.getAttribute("type"), "text");
  await click("精读显示");
  await snap("reading");
  await button("精读显示", dialog).press("ArrowRight");
  await dialog.getByText("全局与列表").waitFor();
  await click("DeepSeek", dialog);
  assert.equal(await input.inputValue(), "mock-test");
  assert.equal(await input.getAttribute("type"), "password");
  await page.mouse.click(1, 1);
  assert(await dialog.isVisible());
  await esc();
  await alert.waitFor();
  await esc();
  await alert.waitFor({ state: "hidden" });
  assert.equal(await input.inputValue(), "mock-test");
  await click("关闭设置");
  await click("放弃更改", alert);
  await dialog.waitFor({ state: "hidden" });
  await click("设置");
  assert.equal(await input.inputValue(), "");
  await input.fill("mock-test");
  await dialog.locator("select").selectOption("deepseek-v4-pro");
  await click("保存设置");
  assert(await focused(button("设置")));
  await page.reload();
  await click("设置");
  await dialog.getByText("已存于此浏览器").waitFor();
  assert.equal(await dialog.locator("select").inputValue(), "deepseek-v4-pro");
  await click("清除密钥");
  await alert.waitFor();
  await snap("confirm");
  await click("取消", alert);
  await page.waitForFunction(
    () => document.activeElement?.textContent === "清除密钥",
  );
  assert.equal(await input.inputValue(), "mock-test");
  await dialog.getByRole("checkbox", { name: /在此浏览器/ }).uncheck();
  await click("保存设置");
  assert(
    await page.evaluate(() => !localStorage.getItem("uta:deepseek:profile")),
  );
  await click("设置");
  await dialog.getByText("仅当前页面", { exact: true }).waitFor();
  await esc();
  await page.reload();
  await click("设置");
  assert.equal(await input.inputValue(), "");
  await click("精读显示");
  await dialog.getByLabel("隐藏助词").check();
  await dialog.getByLabel("语法解析").uncheck();
  await esc();
  await click("我的曲库");
  await page.locator(".panel .song").first().click();
  await click("学习模式");
  await page.locator(".study").getByLabel("隐藏助词").waitFor();
  assert(await page.locator(".study").getByLabel("隐藏助词").isChecked());
  assert.equal(
    await page
      .locator(".study")
      .getByRole("button", { name: /语法解析/ })
      .last()
      .getAttribute("aria-expanded"),
    "false",
  );
  await click("设置");
  await click("精读显示", dialog);
  await click("恢复默认显示");
  await click("关闭设置");
  assert(!(await page.locator(".study").getByLabel("隐藏助词").isChecked()));
  await click("整曲 AI 解析");
  await click("DeepSeek API");
  await click("设置", page.locator(".analysisDialog"));
  await input.fill("mock-test");
  await esc();
  await click("放弃更改", alert);
  await dialog.waitFor({ state: "hidden" });
  assert(await page.locator(".analysisDialog").isVisible());
  await click("关闭解析");
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const [width, height] of [
    [390, 740],
    [320, 540],
    [768, 560],
  ]) {
    await page.setViewportSize({ width, height });
    await click("设置");
    await fits(dialog);
    const save = button("保存设置", dialog);
    await fits(save);
    assert(
      await save.evaluate((e) => {
        const r = e.getBoundingClientRect();
        return e.contains(
          document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
        );
      }),
    );
    if (width === 390) await snap("mobile");
    const tabs = dialog.locator(".prefTabs");
    const top = (await tabs.boundingBox()).y;
    await click("快捷键", dialog);
    assert.equal((await tabs.boundingBox()).y, top);
    await fits(dialog);
    await dialog.evaluate((e) => (e.scrollTop = e.scrollHeight));
    await click("精读显示", dialog);
    await fits(dialog);
    assert.equal(await dialog.evaluate((e) => e.scrollTop), 0);
    assert.equal((await tabs.boundingBox()).y, top);
    await click("关闭设置");
  }
  await page.setViewportSize({ width: 390, height: 660 });
  await click("我的曲库");
  await click("添加歌曲");
  const add = page.getByRole("dialog", { name: "添加歌曲" });
  await fits(add);
  await snap("add");
  await add.getByLabel("别名 / 读音").fill("示例");
  await fits(button("保存", add));
  await esc();
  await page.keyboard.press("Control+k");
  await page.getByLabel("查找歌曲版本").fill("示例曲 合成");
  assert.equal(await page.locator(".finderItem").count(), 1);
  assert.equal(api, 0);
  assert.deepEqual(errors, []);
  console.log(
    "PASS settings, visibility, storage scope, reading sync, nested focus, mobile dialogs and quick switch",
  );
} finally {
  await browser.close();
}
