import type { LineRef, SavedTerm } from "./types.ts";

const segmentation = new Intl.Segmenter("ja", {granularity:"word"});
export function blank(text:string) {
  const words = [...segmentation.segment(text)].filter(w=>w.isWordLike);
  const chosen = words.find(w=>/[一-龯々]/u.test(w.segment)) ??
    words.find(w=>w.segment.length>1) ?? words[0];
  if (!chosen) return;
  const {index,segment}=chosen;
  return {
    prompt:text.slice(0,index)+"＿".repeat(segment.length)+text.slice(index+segment.length),
    answer:segment,
  };
}

export function normalizeAnswer(text:string) {
  return text.normalize("NFKC").toLowerCase()
    .replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-96))
    .replace(/[\s\p{P}]/gu,"");
}
export function matchesAnswer(value:string, answer:string, reading="") {
  const input=normalizeAnswer(value);
  return !!input && (input===normalizeAnswer(answer) ||
    (!!reading && input===normalizeAnswer(reading)));
}

export const termKey=(t:SavedTerm)=>JSON.stringify([t.base,t.pos]);
export function vocabularyStats(lines:LineRef[]) {
  const words=new Map<string,{songs:Set<string>;known:boolean}>();
  for(const {s,l} of lines) for(const term of l.terms??[]) {
    if(term.bookmarked===false) continue;
    const key=termKey(term);
    const item=words.get(key)??{songs:new Set<string>(),known:true};
    item.known &&= term.learned;
    item.songs.add(s.id);
    words.set(key,item);
  }
  const values=[...words.values()];
  return {total:words.size,known:values.filter(w=>w.known).length,shared:values.filter(w=>w.songs.size>1).length};
}

// Surface matches are suggestions only. They never change saved vocabulary.
export function otherExamples(lines:LineRef[], selected:(LineRef & {term:SavedTerm})[]) {
  const excluded=new Set(selected.map(r=>r.s.id));
  const key=termKey(selected[0].term);
  const forms=[...new Set([selected[0].term.base,...selected.map(r=>r.term.surface)])]
    .map(s=>s.normalize("NFKC").trim()).filter(Boolean);
  const results=new Map<string,LineRef>();
  for(const row of lines) {
    if(excluded.has(row.s.id)||results.has(row.s.id)||!row.l.jp.trim()) continue;
    const text=row.l.jp.normalize("NFKC");
    if(row.l.terms?.some(t=>termKey(t)===key)||forms.some(f=>text.includes(f))) results.set(row.s.id,row);
  }
  return [...results.values()];
}
