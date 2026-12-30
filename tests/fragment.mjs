import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { join } from "node:path";
const b = await chromium.launch({ channel: "chrome" });
try {
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  p.setDefaultTimeout(10000);
  const errors = [];
  p.on("pageerror", (err) => errors.push(err.message));
  const shot = async (name, loc = p) => {
    if (process.env.FRAGMENT_SHOTS)
      await loc.screenshot({
        path: join(process.env.FRAGMENT_SHOTS, name + ".png"),
      });
  };
  const btn = (name) => p.getByRole("button", { name, exact: true }).first(),
    click = (name) => btn(name).click();
  const dialog = p.getByRole("dialog", { name: "难句拆练" }),
    audio = p.locator(".screen audio");
  const selected = () =>
    dialog.locator("[data-char][aria-pressed=true]").allTextContents();
  const char = (n) => dialog.locator("[data-char]").nth(n);
  const move = async (el, x) => {
    const rect = await el.boundingBox();
    await p.mouse.move(rect.x + rect.width * x, rect.y + rect.height * 0.68, {
      steps: 6,
    });
  };
  await p.goto(process.env.TEST_URL || "http://127.0.0.1:5173/", {
    timeout: 50000,
  });
  await click("开始练习");
  await p.waitForFunction(
    () => document.querySelector(".screen audio")?.duration > 0,
  );

  await p.getByLabel("倍速", { exact: true }).selectOption("1.25");
  const row = p.locator(".list .lineJapanese").first();
  await row.scrollIntoViewIfNeeded();
  await move(row, 0.05);
  await p.mouse.down();
  await move(row, 0.48);
  await p.mouse.up();
  await dialog.waitFor();
  assert.ok((await selected()).length >= 2);
  await char(2).click();
  await char(3).click();
  assert.equal((await selected()).join(""), "時計");
  await shot("fragment-desktop", dialog);
  const clock = dialog.locator("time").first();
  const old = await clock.innerText();
  await click("起点提前 50 毫秒");
  assert.notEqual(await clock.innerText(), old);
  await click("撤销微调");
  assert.equal(await clock.innerText(), old);
  await click("0.5×");
  await click("循环片段");
  await click("播放片段");
  assert.equal(await audio.evaluate((a) => a.playbackRate), 0.5);
  await p.waitForFunction(
    () => !document.querySelector(".screen audio").paused,
  );
  await click("退出拆练");
  assert.deepEqual(
    await audio.evaluate((a) => [a.paused, a.playbackRate, a.currentTime]),
    [true, 1.25, 0],
  );
  await click("循环");
  await p.waitForFunction(
    () => document.querySelector(".screen audio").currentTime > 0.2,
  );
  await click("拆练");
  await move(char(3), 0.5);
  await p.mouse.down();
  await move(char(2), 0.5);
  await p.mouse.up();
  assert.equal((await selected()).join(""), "時計");
  await click("播放片段");
  await click("开始跟唱");
  await click("开始独立唱");
  assert.ok(await audio.evaluate((a) => a.paused));
  await click("播放原句复唱");
  await dialog.getByRole("button", { name: "能跟唱" }).click();
  await dialog.waitFor({ state: "detached" });
  assert.equal(await btn("循环").getAttribute("aria-pressed"), "true");
  assert.equal(await audio.evaluate((a) => a.playbackRate), 1.25);
  assert.equal(await btn("能跟唱").getAttribute("aria-pressed"), "true");
  await click("暂停");
  await click("循环");
  await click("学习模式");
  await click("拆练");
  await dialog.waitFor();
  await p.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  const actions = p.locator(".sentenceActions");
  assert.ok(
    await actions.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  );
  await click("练歌模式");
  await click("还会卡");
  await click("拆开练习");
  await dialog.waitFor();
  await click("退出拆练");
  await click("困难句连练");
  await btn("结束连练").waitFor();
  await click("拆练");
  await char(2).click();
  await click("循环片段");
  await audio.evaluate((a) => {
    a.dataset.reps = "0";
    a.addEventListener("play", () => {
      a.dataset.reps = String(+a.dataset.reps + 1);
    });
  });
  await click("播放片段");
  await p.waitForFunction(
    () => +document.querySelector(".screen audio").dataset.reps >= 2,
  );
  await click("停止拆练播放");
  await click("退出拆练");
  await btn("结束连练").waitFor();
  await p.waitForFunction(
    () => !document.querySelector(".screen audio").paused,
  );
  await click("结束连练");
  assert.deepEqual(errors, []);
  console.log(
    "PASS practice drag, timing, restore, loop, guided practice, grading, study and Miku",
  );
  await p.close();
  const phone = await b.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  phone.setDefaultTimeout(10000);
  phone.on("pageerror", (err) => errors.push(err.message));
  await phone.goto(process.env.TEST_URL || "http://127.0.0.1:5173/");
  await phone.getByRole("button", { name: "开始练习", exact: true }).click();
  await phone.waitForFunction(
    () => document.querySelector(".screen audio")?.duration > 0,
  );
  const sheet = phone.getByRole("dialog", { name: "难句拆练" });
  const line = phone.locator(".list .lineJapanese").first();
  await line.scrollIntoViewIfNeeded();
  const box = await line.boundingBox();
  const touch = await phone.context().newCDPSession(phone);
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: box.x + 8, y: box.y + box.height * 0.7 }],
  });
  await sheet.waitFor();
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  assert.equal(
    await sheet.locator("[aria-pressed=true][data-char]").count(),
    1,
  );
  await sheet.locator("[data-char]").nth(1).tap();
  await sheet.locator("[data-char]").nth(4).tap();
  assert.equal(
    await sheet.locator("[aria-pressed=true][data-char]").count(),
    4,
  );
  await shot("fragment-mobile", phone);
  assert.ok(await sheet.evaluate((d) => d.scrollWidth <= d.clientWidth + 1));
  await phone.getByRole("button", { name: "退出拆练" }).click();
  await phone.getByRole("button", { name: "学习模式" }).click();
  await phone.getByRole("button", { name: "拆练" }).waitFor();

  assert.ok(
    await phone
      .locator(".sentenceActions")
      .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS queue restoration and mobile long press, tap and study layout",
  );
} finally {
  await b.close();
}
