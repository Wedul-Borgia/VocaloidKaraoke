import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser=await chromium.launch({channel:"chrome"});
try {
  const p=await browser.newPage();
  p.setDefaultTimeout(7000);
  const errors=[];
  p.on("pageerror",e=>errors.push(e.message));
  const click=name=>p.getByRole("button",{name,exact:true}).first().click();
  await p.goto(process.env.TEST_URL || "http://127.0.0.1:5173/");
  await click("我的曲库");
  await click("本地导入");
  const wav=Buffer.alloc(44+8000*2*4);
  wav.write("RIFF");wav.writeUInt32LE(wav.length-8,4);wav.write("WAVEfmt ",8);
  wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32);
  wav.writeUInt16LE(16,34);wav.write("data",36);wav.writeUInt32LE(wav.length-44,40);
  const audio={name:"Alpha.wav",mimeType:"audio/wav",buffer:wav};
  await p.getByLabel("选择本地媒体和字幕").setInputFiles([audio,{...audio,name:"Beta.wav"},
    {name:"Alpha.srt",mimeType:"text/plain",buffer:Buffer.from("1\n00:00:00,000 --> 00:00:03,000\nSample")}]);
  await p.getByLabel("导入方式").selectOption("group");
  await p.getByLabel("歌曲名称",{exact:true}).fill("LocalTest");
  await click("导入曲库 (2)");
  await p.locator(".song").filter({hasText:"LocalTest"}).waitFor();
  await p.reload();
  await click("我的曲库");
  await click("管理 LocalTest");
  await p.getByText("Beta",{exact:false}).last().waitFor();
  await p.locator("dialog[open]").getByRole("button",{name:"练歌",exact:true}).first().click();
  await p.getByLabel("播放进度").waitFor();
  assert.equal(await p.locator("audio").evaluate(el=>el.duration),4);
  await click("播放");
  await p.waitForFunction(()=>document.querySelector("audio").currentTime > 0.1);
  await click("暂停");
  await click("全屏播放");
  await p.locator(".ktvLine").first().waitFor();
  await click("退出 KTV");
  await p.locator(".ktvHead").waitFor({state:"detached"});
  await click("我的曲库");
  await click("本地导入");
  const video = await p.evaluate(async()=>{
    const c=document.createElement("canvas");
    const ctx=c.getContext("2d");
    const stream=c.captureStream(12);
    const rec=new MediaRecorder(stream,{mimeType:"video/webm;codecs=vp8"});
    const chunks=[];
    rec.ondataavailable=e=>chunks.push(e.data);
    const done=new Promise(resolve=>{rec.onstop=resolve});
    rec.start();
    for(let i=0;i<12;i++){
      ctx.fillRect(i*10,20,10,10);
      await new Promise(resolve=>setTimeout(resolve,90));
    }
    rec.stop();await done;
    stream.getTracks().forEach(track=>track.stop());
    return Array.from(new Uint8Array(await new Blob(chunks).arrayBuffer()));
  });
  const clip={name:"Clip.webm",mimeType:"video/webm",buffer:Buffer.from(video)};
  await p.getByLabel("选择本地媒体和字幕").setInputFiles(clip);
  await click("导入曲库 (1)");
  await p.locator(".song").filter({hasText:"Clip"}).click();
  await p.getByLabel("播放进度").waitFor();
  await click("播放");
  await p.waitForFunction(()=>document.querySelector("video.localVideo")?.currentTime>0.05);
  await click("我的曲库");
  // Simulate a metadata-only backup in this isolated profile.
  await p.evaluate(()=>new Promise((resolve,reject)=>{
    const req=indexedDB.open("uta-note");
    req.onsuccess=()=>{
      const db=req.result,tx=db.transaction("library","readwrite");
      const store=tx.objectStore("library");
      const keys=store.getAllKeys();
      keys.onsuccess=()=>store.delete(keys.result.find(k=>String(k).startsWith("local:video:")));
      tx.oncomplete=()=>{db.close();resolve()};
      tx.onabort=reject;
    };
  }));
  await p.locator(".song").filter({hasText:"Clip"}).click();
  await p.getByText(/此浏览器没有媒体文件/).waitFor();
  await p.getByLabel("重新关联媒体").setInputFiles(clip);
  await p.getByLabel("播放进度").waitFor();
  console.log("WebM playback and re-link passed");
  assert.deepEqual(errors,[]);
  console.log("Local import, grouping, reload, playback and KTV passed");
} finally {await browser.close();}
