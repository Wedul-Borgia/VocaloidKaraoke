import {chromium} from "playwright-core";
import assert from "node:assert/strict";
import {sample} from "../src/domain/model.ts";
import {blank} from "../src/domain/japanese.ts";

const browser=await chromium.launch({channel:"chrome"});
try {
  const p=await browser.newPage({viewport:{width:1366,height:850}});
  p.setDefaultTimeout(6000);
  const errors=[];
  p.on("pageerror",e=>errors.push(e.message));
  const click=name=>p.getByRole("button",{name,exact:true}).first().click();
  await p.goto(process.env.TEST_URL || "http://127.0.0.1:5173/");
  await click("开始练习");
  await p.getByRole("button",{name:"播放",exact:true}).first().waitFor();
  const song=sample(), line=song.versions[0].lines[0];
  for(const mode of ["歌词听写","歌词填空"]){
    await click("难句专项");
    await click(mode);
    await click("开始专项");
    const prompt=p.locator(".guidePrompt .guideLine");
    const input=p.locator(".listeningAnswer input");
    await input.waitFor();
    const fill=mode==="歌词填空";
    if (!fill) assert.equal(await prompt.locator(".blindCue").count(),1);
    assert.equal(await prompt.locator("rt").count(),0);
    if(fill) assert.match(await prompt.innerText(),/＿/);
    await input.fill("h");
    await input.dispatchEvent("keydown",{key:"Enter",code:"Enter",isComposing:true});
    assert.equal(await p.locator(".listeningAnswer [role=status]").count(),0);
    if(fill) await click("核对答案");
    await input.fill(fill?blank(line.jp).answer:line.kana);
    await input.press("Enter");
    await p.locator(".listeningAnswer [data-correct=true]").waitFor();
    await p.setViewportSize({width:375,height:812});
    assert.ok(await p.evaluate(()=>document.body.scrollWidth<=innerWidth));
    await p.setViewportSize({width:1366,height:850});
    await click("下一题（不自评）");
    await click("结束本轮");
    await p.getByText("首次核对正确 "+(fill?0:1)+" / 1 句").waitFor();
    if(fill){
      await click("再练剩余 3 句");
      await input.waitFor();
      assert.equal(await input.inputValue(),"");
      await click("结束本轮");
    }
    await click("完成专项");
  }
  line.terms=[{base:"駅",surface:"駅",pos:"名词",reading:"えき",meaning:"站",learned:true}];
  const other=structuredClone(song);
  other.id="other";other.name="关联测试";
  const v=other.versions[0];
  v.url="https://www.youtube.com/watch?v=abcdefghijk";v.key="yt:abcdefghijk";v.lines[0].terms=[];
  await click("练习手帐");
  await p.locator("input[type=file]").setInputFiles({name:"book.json",mimeType:"application/json",
    buffer:Buffer.from(JSON.stringify({version:1,songs:[song,other]}))});
  await click("导入并覆盖冲突");
  await p.getByText("曲库已导入").waitFor();
  await click("生词本");
  await click("查找其他歌曲例句");
  assert.match(await p.locator(".exampleLine").innerText(),/关联测试/);
  assert.equal(await p.getByLabel("收藏词掌握进度").getAttribute("value"),"1");
  assert.deepEqual(errors,[]);
  console.log("PASS dictation, IME guard, fill, retry, vocabulary and cross-song matches");
}finally{await browser.close()}
