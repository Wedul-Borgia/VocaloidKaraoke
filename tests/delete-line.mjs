import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage();
  p.setDefaultTimeout(5000);
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await p.goto("http://127.0.0.1:5173/");
  await click("开始练习");
  await click("编辑模式");
  const times = () => p.locator(".cueTime time").allTextContents();
  async function remove(accept) {
    await p.locator('.cueRow.selected [data-action="删除"]').click();
    const prompt = p.getByRole("alertdialog");
    const message = await prompt.innerText();
    await prompt
      .getByRole("button", { name: accept ? "确认删除" : "取消" })
      .click();
    await prompt.waitFor({ state: "hidden" });
    if (accept) await p.getByText("已保存", { exact: true }).waitFor();
    return message;
  }
  await p.getByLabel("搜索歌词或读音").fill("夕焼け");
  await p.locator(".cueTime").click();
  assert.match(await remove(false), /00:05.000.*夕焼け/);
  await remove(true);
  await p.getByLabel("搜索歌词或读音").fill("");
  assert.deepEqual(await times(), ["00:00.000", "00:10.000"]);
  await click("撤销");
  assert.equal(
    await p.locator(".cueRow.selected time").innerText(),
    "00:05.000",
  );
  await click("重做");
  await remove(true);
  await remove(true);
  await p.getByText("当前版本已没有歌词。").waitFor();
  await click("撤销");
  await p.getByText("已保存", { exact: true }).waitFor();
  assert.deepEqual(await times(), ["00:00.000"]);
  await p.reload();
  await click("继续练习");
  await click("编辑模式");
  await p.locator(".cueTime").waitFor();
  assert.deepEqual(await times(), ["00:00.000"]);
  console.log(
    "PASS filtered deletion, cancel, undo/redo, last line and reload",
  );
} finally {
  await browser.close();
}
