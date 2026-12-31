import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { readFile } from "node:fs/promises";
import {voiceWav} from "../src/domain/recording.ts";
import {unpack} from "../src/browser/transfer.ts";

const browser=await chromium.launch({channel:"chrome"});
try {
  const errors=[];
  async function open() {
    const page=await browser.newPage({viewport:{width:390,height:844}});
    await page.route("**/api/storage",route=>route.fulfill({json:{active:false}}));
    page.on("pageerror",e=>errors.push(e.message));
    page.setDefaultTimeout(8000);
    await page.goto(process.env.TEST_URL||"http://127.0.0.1:5173/");
    const click=name=>page.getByRole("button",{name,exact:true}).first().click();
    await click("我的曲库");
    return {page,click};
  }
  const {page,click}=await open();
  const wav=Buffer.from(await voiceWav(new Float32Array(48000),16000).arrayBuffer());
  await click("本地导入");
  await page.getByLabel("选择本地媒体和字幕").setInputFiles({name:"Transfer.wav",mimeType:"audio/wav",buffer:wav});
  await click("导入曲库 (1)");
  await page.locator(".song").filter({hasText:"Transfer"}).waitFor();
  await page.evaluate(bytes=>new Promise((resolve,reject)=>{
    localStorage.setItem("uta:deepseek:profile",JSON.stringify({key:"private-test-key"}));
    localStorage.setItem("uta:timelineOpen","false");
    const req=indexedDB.open("uta-note-recordings",1);
    req.onupgradeneeded=()=>req.result.createObjectStore("takes",{keyPath:"id"}).createIndex("version","version");
    req.onsuccess=()=>{
      const db=req.result, tx=db.transaction("takes","readwrite");
      tx.objectStore("takes").add({id:"test",version:"demo",created:Date.now(),range:{a:0,b:3000},
        label:"测试",favorite:true,best:true,marks:[{at:100,kind:"节奏"}],audio:new Blob([new Uint8Array(bytes)],{type:"audio/wav"})});
      tx.oncomplete=()=>{db.close();resolve()};tx.onabort=reject;
    };
  }),[...wav]);
  await click("备份与迁移");
  const download=page.waitForEvent("download");
  await click("导出 ZIP 备份");
  const buffer=await readFile(await (await download).path());
  const value=await unpack(new Blob([buffer]));
  assert.equal(value.takes.length,1);assert.equal(value.media.length,1);
  assert.equal(buffer.includes("private-test-key"),false);
  const dest=await open();
  const q=dest.page;
  const zip={name:"迁移.zip",mimeType:"application/zip",buffer};
  async function restore(again) {
    await dest.click("备份与迁移");
    if(!again){
      await q.getByLabel("选择 ZIP 恢复").setInputFiles({...zip,buffer:Buffer.from("invalid")});
      await q.locator(".transfer [role=alert]").waitFor();
    }
    await q.getByLabel("选择 ZIP 恢复").setInputFiles(zip);
    await q.getByText(/恢复预览/).waitFor();
    assert.ok(await q.locator(".transfer").evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    if(!again) await q.getByLabel(/覆盖显示偏好/).check();
    await dest.click("确认恢复");
    await q.getByText(/恢复完成/).waitFor();
    if(again) assert.match(await q.locator(".transfer").innerText(),/新增 0 份录音/);
    await dest.click("完成");
  }
  await restore(false);
  await restore(true);
  await q.reload();
  await dest.click("我的曲库");
  await q.locator(".song").filter({hasText:"Transfer"}).click();
  await q.getByLabel("播放进度").waitFor();
  assert.equal(await q.locator("audio").evaluate(a=>a.duration),3);
  assert.equal(await q.evaluate(()=>localStorage.getItem("uta:timelineOpen")),"false");
  const take=await q.evaluate(()=>new Promise(resolve=>{
    const req=indexedDB.open("uta-note-recordings");
    req.onsuccess=()=>{
      const lookup=req.result.transaction("takes").objectStore("takes").getAll();
      lookup.onsuccess=()=>resolve(lookup.result.map(t=>[t.favorite,t.best,t.marks[0].kind,t.audio.size]));
    };
  }));
  assert.deepEqual(take,[[true,true,"节奏",wav.length]]);
  assert.deepEqual(errors,[]);
  console.log("PASS ZIP export, invalid preview, clean restore, duplicates, media, settings and recording metadata");
} finally {await browser.close()}
