import assert from "node:assert/strict";
import test from "node:test";
import { unzipSync,zipSync } from "fflate";
import {pack,unpack} from "../src/browser/transfer.ts";
import {sample} from "../src/domain/model.ts";
const make=()=>({songs:[sample()],takes:[{id:"t",version:"demo",created:100,range:{a:0,b:2000},
  label:"demo",marks:[{at:50,kind:"节奏"}],shiftMs:-40,audio:new Blob(["mock"],{type:"audio/wav"})}],
  media:[],settings:{"uta:libraryView":"list"}});
test("迁移包保留录音、校准和标记",async()=>{
  const data=make();
  const restored=await unpack(await pack(data));
  assert.deepEqual(restored.songs,data.songs);
  assert.equal(restored.takes[0].shiftMs,-40);
  assert.deepEqual(restored.takes[0].marks,data.takes[0].marks);
  assert.equal(await restored.takes[0].audio.text(),"mock");
});
test("校验清单、音频和意外文件",async()=>{
  const zip=await pack(make());
  for(const name of ["manifest.json","takes/0","../file"]){
    const entries=unzipSync(new Uint8Array(await zip.arrayBuffer()));
    entries[name]=new Uint8Array([1]);
    await assert.rejects(unpack(new Blob([zipSync(entries,{level:0})])));
  }
});
test("拒绝导入凭据或重复录音编号",async()=>{
  const data=make();
  data.settings["uta:deepseek:profile"]="untrusted";
  await assert.rejects(unpack(await pack(data)));
  data.settings={};
  data.takes.push(data.takes[0]);
  await assert.rejects(unpack(await pack(data)));
});
