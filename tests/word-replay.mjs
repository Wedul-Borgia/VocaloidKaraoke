import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({
    viewport: { width: 1366, height: 768 },
    reducedMotion: "reduce",
  });
  p.setDefaultTimeout(12000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route("**/api/dictionary", (route) =>
    route.fulfill({ json: { entry: { meaning: "模拟释义" } } }),
  );
  await p.goto(process.env.TEST_URL || "http://127.0.0.1:5173/");
  const button = (name) => p.getByRole("button", { name, exact: true }).first();
  const click = (name) => button(name).click();
  const card = p.locator(".wordCard");
  const paused = () =>
    p.waitForFunction(() => document.querySelector("audio").paused);
  const starts = () => p.evaluate(() => window.starts);
  const reset = () =>
    p.evaluate(() => {
      window.starts = [];
    });
  const waitGap = () =>
    p.waitForFunction(
      () =>
        document.querySelector(".repeatWord[data-playing=true]") &&
        document.querySelector("audio").paused &&
        window.starts.length === 1,
    );
  const checkStopped = async () => {
    // Observe longer than the scheduled inter-pass gap.
    await p.waitForTimeout(600);
    assert.equal((await starts()).length, 1);
    assert(await p.locator("audio").evaluate((el) => el.paused));
  };
  await click("开始练习");
  await click("学习模式");
  await click("精读 時計");
  await card.waitFor();
  await button("听片段").waitFor();
  await paused();
  await p.evaluate(() => {
    window.starts = [];
    const a = document.querySelector("audio");
    a.addEventListener("play", () =>
      window.starts.push({ media: a.currentTime, wall: performance.now() }),
    );
  });
  await click("连听 3 遍");
  await card.getByText("2 / 3", { exact: true }).waitFor();
  await card.screenshot({ path: ".test-v123-card.png" });
  await card.getByText("3 / 3", { exact: true }).waitFor();
  await button("连听 3 遍").waitFor();
  await paused();
  const passes = await starts();
  assert.equal(passes.length, 3);
  for (let i = 1; i < 3; i++) {
    assert(Math.abs(passes[i].media - passes[0].media) < 0.12);
    assert(passes[i].wall - passes[i - 1].wall > 380);
  }
  assert(
    Math.abs(
      (await p.locator("audio").evaluate((el) => el.currentTime)) -
        passes[0].media,
    ) < 0.12,
  );
  await reset();
  await click("连听 3 遍");
  await waitGap();
  await click("停止连听");
  await checkStopped();
  await click("Jisho");
  await card.getByText("模拟释义").waitFor();
  await reset();
  await click("连听 3 遍");
  await waitGap();
  await click("听原句");
  await button("停止原句").waitFor();
  await p.waitForTimeout(650);
  assert.equal((await starts()).length, 2);
  assert((await starts())[1].media < 0.2);
  assert.match(await card.innerText(), /模拟释义/);
  await click("停止原句");
  await paused();
  await reset();
  await click("连听 3 遍");
  await waitGap();
  await p.keyboard.press("ArrowUp");
  await card.locator("h2").filter({ hasText: "の" }).waitFor();
  await button("连听 3 遍").waitFor();
  await paused();
  await p.waitForTimeout(550);
  assert.equal((await starts()).length, 2);
  assert.equal(await card.locator(".lookupPreview").count(), 0);
  await reset();
  await click("连听 3 遍");
  await waitGap();
  await p.keyboard.press("Escape");
  await card.waitFor({ state: "hidden" });
  await checkStopped();
  await click("精读 駅");
  await card.waitFor();
  for (const [width, height] of [
    [1040, 760],
    [390, 844],
    [320, 640],
    [844, 390],
    [568, 320],
  ]) {
    await p.setViewportSize({ width, height });
    await p.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done(true))),
        ),
    );
    const clipped = await p
      .locator(".wordPlayback button")
      .evaluateAll((buttons) =>
        buttons
          .filter((el) => {
            const box = el.getBoundingClientRect();
            return (
              el.scrollWidth > el.clientWidth + 1 ||
              box.bottom > innerHeight + 1 ||
              box.left < 0 ||
              box.right > innerWidth + 1 ||
              !el.contains(
                document.elementFromPoint(
                  box.left + box.width / 2,
                  box.top + box.height / 2,
                ),
              )
            );
          })
          .map((el) => el.outerHTML.slice(0, 120)),
      );
    assert.deepEqual(clipped, [], width + "px " + JSON.stringify(clipped));
    if (width === 390) await p.screenshot({ path: ".test-v123-phone.png" });
  }
  await p.setViewportSize({ width: 1366, height: 768 });
  await paused();
  await reset();
  await click("连听 3 遍");
  await waitGap();
  await click("练歌模式");
  await card.waitFor({ state: "hidden" });
  await checkStopped();
  assert.deepEqual(errors, []);
  console.log(
    "PASS 3 passes, gap cancellation, sentence comparison, switching, closing and five screen sizes",
  );
} finally {
  await browser.close();
}
