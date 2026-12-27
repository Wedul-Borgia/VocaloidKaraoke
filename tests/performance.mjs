import { chromium } from "playwright-core";
import assert from "node:assert/strict";

// Compare production builds on the same computer. Timings are diagnostic,
// not pass/fail thresholds: CPU load and browser frame rates vary.
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const requests = [];
  await page.route("**/api/dictionary", (route) => {
    const { base } = route.request().postDataJSON();
    requests.push(base);
    return route.fulfill({ json: { entry: { meaning: base + "释义" } } });
  });
  await page.goto(process.env.TEST_URL || "http://127.0.0.1:5173/");
  const button = (name) =>
    page.getByRole("button", { name, exact: true }).first();
  const click = (name) => button(name).click();
  await click("开始练习");
  await click("学习模式");
  await click("精读 駅");
  await page.locator(".wordCard").waitFor();
  const lookups = await page.evaluate(async () => {
    const times = [];
    for (let i = 0; i < 10; i++) {
      const start = performance.now();
      const word = i % 2 ? "駅" : "時計";
      document.querySelector(`.wordRow[aria-label="精读 ${word}"]`).click();
      while (true) {
        await new Promise(requestAnimationFrame);
        if (performance.now() - start > 4000)
          throw Error(
            "Word switch stalled: " +
              document.querySelector(".wordCard h2")?.textContent,
          );
        if (document.querySelector(".wordCard h2")?.textContent.includes(word))
          break;
      }
      const source = [...document.querySelectorAll(".wordCard button")].find(
        (el) => el.textContent.includes("Jisho"),
      );
      source.click();
      do {
        await new Promise(requestAnimationFrame);
        if (performance.now() - start > 4000) throw Error("Lookup stalled");
      } while (
        !document
          .querySelector(".lookupPreview")
          ?.textContent.includes(word + "释义")
      );
      times.push(Math.round(performance.now() - start));
    }
    return times;
  });
  assert.deepEqual(
    requests,
    Array.from({ length: 10 }, (_, i) => (i % 2 ? "駅" : "時計")),
  );
  console.log("lookup ms", lookups.join(","));
  await click("关闭词卡");
  await click("练歌模式");
  const count = 400;
  const rows = Array.from(
    { length: count },
    (_, i) =>
      "[" +
      String(Math.floor(i / 300)).padStart(2, "0") +
      ":" +
      String(Math.floor(i / 5) % 60).padStart(2, "0") +
      "." +
      (i % 5) * 2 +
      "0]明日と空の色を見ている " +
      i,
  );
  await page.locator(".lyricTool input[type=file]").setInputFiles({
    name: "long.lrc",
    mimeType: "text/plain",
    buffer: Buffer.from(rows.join("\n")),
  });
  await click("加入当前版本");

  await page
    .locator(".list button")
    .nth(count - 1)
    .waitFor();
  await page
    .locator(".list button")
    .last()
    .locator("ruby")
    .first()
    .waitFor({ state: "attached" });
  const session = await page.context().newCDPSession(page);
  await session.send("Performance.enable");
  const metrics = async () =>
    Object.fromEntries(
      (await session.send("Performance.getMetrics")).metrics.map(
        ({ name, value }) => [name, value],
      ),
    );
  const before = await metrics();
  const frames = await page.evaluate(async () => {
    const list = document.querySelector(".list"),
      audio = document.querySelector("audio");
    await audio.play();
    list.dispatchEvent(new WheelEvent("wheel", { deltaY: 100, bubbles: true }));
    const delays = [];
    let t = performance.now(),
      last = t;
    while (performance.now() - t < 2400) {
      await new Promise(requestAnimationFrame);
      const now = performance.now();
      delays.push(now - last);
      last = now;
      list.scrollTop =
        (list.scrollHeight - list.clientHeight) * Math.min(1, (now - t) / 2400);
    }
    audio.pause();
    if (
      list.scrollTop + list.clientHeight < list.scrollHeight - 2 ||
      audio.currentTime < 1
    )
      throw Error("Playback or scrolling stalled");
    delays.sort((a, b) => a - b);
    return {
      frames: delays.length,
      p95: Math.round(delays[Math.floor(delays.length * 0.95)]),
      over50: delays.filter((n) => n > 50).length,
      max: Math.round(delays.at(-1)),
    };
  });
  const after = await metrics();
  console.log(
    "scroll",
    frames,
    "script ms",
    Math.round((after.ScriptDuration - before.ScriptDuration) * 1000),
  );
  await button("恢复跟随").waitFor();
  await click("恢复跟随");
  await page.waitForFunction(() => {
    const list = document.querySelector(".list").getBoundingClientRect(),
      active = document.querySelector(".list .active")?.getBoundingClientRect();
    return (
      active &&
      Math.abs(active.top + active.height / 2 - list.top - list.height / 2) < 4
    );
  });
  // Ignore the first cycle (lazy imports). Time through the frame after layout.
  const modes = await page.evaluate(async () => {
    const selectors = [
      ".list .song:last-child",
      ".studySentence",
      ".cueRow:last-child",
    ];
    const results = [[], [], []];
    const nodes = [];
    const audio = document.querySelector("audio");
    for (let round = 0; round < 4; round++) {
      for (const i of [1, 2, 0]) {
        const start = performance.now();
        document.querySelectorAll(".modeSwitch button")[i].click();
        do {
          await new Promise(requestAnimationFrame);
          if (performance.now() - start > 7000)
            throw Error("Mode stalled: " + selectors[i]);
        } while (!document.querySelector(selectors[i]));
        document.querySelector(selectors[i]).getBoundingClientRect();
        await new Promise(requestAnimationFrame);
        if (document.querySelector("audio") !== audio)
          throw Error("Player remounted");
        if (round) results[i].push(Math.round(performance.now() - start));
        else
          nodes[i] = document
            .querySelector(".practice")
            .querySelectorAll("*").length;
      }
    }
    return { results, nodes };
  });
  console.log("warm mode ms [practice, study, editor]", modes);
  // Jump to a previously offscreen annotation and exercise the delegated
  // button and keyboard paths after remounting the practice list.
  const first = page.locator(".list .song").first();
  await first.focus();
  await first.press("ArrowDown");
  assert(
    await page
      .locator(".list .song")
      .nth(1)
      .evaluate((el) => el === document.activeElement),
  );
  await first.locator("rt").first().click();
  await page.waitForFunction(
    () => document.querySelector("audio").currentTime < 1,
  );
  await click("编辑模式");
  const deep = page.locator('.cueRow[data-line="350"]');
  await deep.locator(".cueTime").click();
  await deep.locator(".cueTime[aria-current=true]").waitFor();
  await deep.locator("rt").first().click();
  await page.getByLabel("平假名读音").waitFor();
  assert(
    await deep.evaluate((el) => {
      const row = el.getBoundingClientRect(),
        list = el.parentElement.getBoundingClientRect();
      return row.top >= list.top - 1 && row.bottom <= list.bottom + 1;
    }),
    "Selected lyric scrolled out of the editor",
  );
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
