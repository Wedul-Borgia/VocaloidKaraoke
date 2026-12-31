import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { validate, type Song } from "../domain/model.ts";
import type { Take } from "../domain/recording.ts";
import { videoFile, mediaPattern } from "../domain/media.ts";

export const preferences = ["uta.ktv.v1","uta:reading-layout","uta:libraryView","uta:timelineOpen","uta.lyrics.source"];
export const maxBytes = 384 * 1024 * 1024;
export type Transfer = {
  songs:Song[];
  media:{key:string;file:File}[];
  takes:Take[];
  settings:Record<string,string>;
};
function check(value:unknown):asserts value {
  if(!value) throw Error("备份格式无效或文件已损坏。");
}
function validTake(t:Omit<Take,"audio">) {
  check(typeof t.id==="string" && t.id && typeof t.version==="string" && t.version &&
    Number.isSafeInteger(t.created) && t.created>=0 && t.created<8640000000000000 &&
    typeof t.label==="string" && Number.isFinite(t.range?.a) && t.range.a>=0 &&
    Number.isFinite(t.range.b) && t.range.b>t.range.a &&
    Array.isArray(t.marks) && t.marks.every(m=>Number.isFinite(m?.at)&&["节奏","发音"].includes(m.kind)) &&
    (t.shiftMs===undefined||Number.isFinite(t.shiftMs)) &&
    [t.title,t.note].every(x=>x===undefined||typeof x==="string") &&
    [t.best,t.favorite].every(x=>x===undefined||typeof x==="boolean") &&
    (t.origin===undefined||[t.origin.song,t.origin.version,t.origin.line].every(x=>typeof x==="string")));
}
async function digest(data:Uint8Array) {
  const hash=await crypto.subtle.digest("SHA-256",data as Uint8Array<ArrayBuffer>);
  return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,"0")).join("");
}

export async function pack(data:Transfer) {
  const files:Record<string,Uint8Array>={};
  let total=0;
  async function add(path:string,blob:Blob) {
    total+=blob.size;
    if(total>maxBytes) throw Error("所选内容超过 384 MiB，请分开导出或减少选择。");
    const bytes=new Uint8Array(await blob.arrayBuffer());
    files[path]=bytes;
    return {type:blob.type,hash:await digest(bytes)};
  }
  const media=[],takes=[];
  for(const {key,file} of data.media)
    media.push({key,name:file.name,...await add("media/"+media.length,file)});
  for(const {audio,...info} of data.takes) {
    validTake(info);
    takes.push({info,...await add("takes/"+takes.length,audio)});
  }
  files["manifest.json"]=strToU8(JSON.stringify({
    format:"uta-note",version:1,songs:data.songs,settings:data.settings,media,takes,
  }));
  files["manifest.sha256"]=strToU8(await digest(files["manifest.json"]));
  if(files["manifest.json"].length>32*1024*1024 || Object.keys(files).length>10000)
    throw Error("备份清单过大，请减少所选内容。");
  return new Blob([new Uint8Array(zipSync(files,{level:0}))],{type:"application/zip"});
}

export async function unpack(file:Blob):Promise<Transfer> {
  if(file.size>maxBytes+36*1024*1024) throw Error("此 ZIP 超出可恢复大小。");
  const paths=new Set<string>();
  let total=0;
  const files=unzipSync(new Uint8Array(await file.arrayBuffer()),{filter(entry){
    const name=entry.name;
    check(entry.compression===0 && entry.size===entry.originalSize && !paths.has(name) &&
      /^(manifest\.(json|sha256)|(media|takes)\/\d+)$/.test(name) && paths.size<10000);
    paths.add(name);
    total+=entry.size;
    check(total<=file.size);
    return true;
  }});
  const manifest=files["manifest.json"];
  check(manifest && manifest.length<=32*1024*1024 && files["manifest.sha256"]?.length===64);
  check(await digest(manifest)===strFromU8(files["manifest.sha256"]));
  const data=JSON.parse(strFromU8(manifest));
  check(data?.format==="uta-note" && data.version===1 && Array.isArray(data.media) &&
    Array.isArray(data.takes) && paths.size===2+data.media.length+data.takes.length);
  const songs=validate({version:1,songs:data.songs});
  const keys=new Set(songs.flatMap(s=>s.versions.map(v=>v.key)));
  const settings:Record<string,string>={};
  for(const [k,v] of Object.entries(data.settings)) {
    check(preferences.includes(k) && typeof v==="string" && v.length<16384);
    settings[k]=v;
  }
  const media:Transfer["media"]=[],takes:Take[]=[];
  const ids=new Set<string>();
  for(const item of data.media) {
    const bytes=files["media/"+media.length];
    check(bytes?.length && await digest(bytes)===item.hash && typeof item.type==="string" &&
      keys.delete(item.key) && item.key.startsWith("local:") && typeof item.name==="string" &&
      mediaPattern.test(item.name) && videoFile(item.name)===item.key.startsWith("local:video:"));
    media.push({key:item.key,file:new File([new Uint8Array(bytes)],item.name,{type:item.type})});
  }
  for(const item of data.takes) {
    validTake(item.info);
    const bytes=files["takes/"+takes.length];
    check(bytes?.length && await digest(bytes)===item.hash && !ids.has(item.info.id) &&
      typeof item.type==="string" && (!item.type || item.type.startsWith("audio/")));
    ids.add(item.info.id);
    takes.push({...item.info,audio:new Blob([new Uint8Array(bytes)],{type:item.type})});
  }
  return {songs,settings,media,takes};
}
