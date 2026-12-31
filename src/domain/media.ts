import { empty, states, uid, type Song, type Version } from "./model.ts";
import { parseTimed } from "./lyrics/lyrics.ts";

export const mediaPattern = /\.(mp3|m4a|aac|ogg|wav|flac|opus|mp4|webm|mov|m4v)$/i;
export const subtitlePattern = /\.(lrc|srt|ass)$/i;
export const stem = (name: string) => name.replace(/\.[^.]+$/, "").trim();
export const videoFile = (name: string) => /\.(mp4|webm|mov|m4v)$/i.test(name);

function timestamp(value: string) {
  const match = /^(\d{1,3}):([0-5]\d):([0-5]\d)[.,](\d{1,3})$/.exec(value.trim());
  if (!match) throw Error("字幕时间格式错误");
  return (+match[1] * 3600 + +match[2] * 60 + +match[3]) * 1000 + Number(match[4].padEnd(3,"0"));
}

export function subtitles(name: string, text: string) {
  text = text.replace(/^\uFEFF/, "").replace(/\r\n?/g,"\n").trim();
  if (/\.lrc$/i.test(name)) return parseTimed(text);
  const rows: Version["lines"] = [];
  function add(start: string, end: string, value: string) {
    const a = timestamp(start), b = timestamp(end);
    const [jp, ...translation] = value.replace(/\{\\[^}]*\}|<[^>]+>/g,"")
      .split(/\n|\\[Nn]/).map(t => t.trim()).filter(Boolean);
    if (b <= a) throw Error("字幕结束时间应晚于开始时间");
    if (jp) rows.push({...empty(a), b, jp, zh:translation.join(" ")});
  }
  if (/\.srt$/i.test(name)) {
    for (const block of text.split(/\n\s*\n/)) {
      const lines = block.split("\n");
      if (/^\d+$/.test(lines[0].trim())) lines.shift();
      const times = lines.shift()?.split(/\s*-->\s*/);
      if (!times?.[1]) throw Error("SRT 时间轴无效");
      add(times[0], times[1].split(/\s/)[0], lines.join("\n"));
    }
  } else {
    for (const row of text.split("\n")) {
      if (!/^Dialogue:/i.test(row)) continue;
      const parts = row.split(",");
      if (parts.length < 10) throw Error("ASS 对话格式无效");
      add(parts[1], parts[2], parts.slice(9).join(","));
    }
  }
  return rows.sort((a,b) => a.a-b.a);
}

export async function localVersions(files: File[]) {
  const media = files.filter(f => mediaPattern.test(f.name));
  const lyrics = files.filter(f => subtitlePattern.test(f.name));
  if (!media.length) throw Error("请至少选择一个本地音频或视频。");
  const result = [];
  const used = new Set<File>();
  for (const file of media) {
    const title = stem(file.name);
    if (!title || !file.size) throw Error(file.name + " 文件为空或名称无效。");
    const matches = lyrics.filter(l => stem(l.name).toLowerCase() === title.toLowerCase());
    if (matches.length > 1) throw Error(title + " 有多个同名字幕，请只保留一个。");
    const lyric = matches[0] ?? (media.length === 1 && lyrics.length === 1 ? lyrics[0] : undefined);
    const version: Version = {
      key: "local:" + (videoFile(file.name) ? "video:" : "audio:") + uid(),
      url: "", label: title, pos: 0, visited: 0, lines: [],
    };
    if (lyric) {
      if (lyric.size > 5 * 1024 ** 2) throw Error(lyric.name + " 超过 5 MiB。");
      used.add(lyric);
      try {
        version.lines = subtitles(lyric.name, await lyric.text());
        if (!version.lines.length) throw Error();
      } catch { throw Error(lyric.name + " 无法解析，请检查 UTF-8 编码和时间轴。"); }
    }
    result.push({file, version});
  }
  const extra = lyrics.find(l => !used.has(l));
  if (extra) throw Error(extra.name + " 未匹配媒体，请检查文件名。");
  return result;
}

export function withMedia(songs: Song[], versions: Version[], target: string, name: string): Song[] {
  if (target && target !== "group") {
    if (!songs.some(s => s.id === target)) throw Error("目标歌曲不存在");
    return songs.map(s => s.id === target ? {...s,versions:[...s.versions,...versions]} : s);
  }
  const groups = target === "group" ? [versions] : versions.map(v => [v]);
  return [...groups.map(group => ({
    id: uid(), name: target ? name.trim() : group[0].label, alias:"", author:"", singer:"",
    state:states[0], history:[], versions:group,
  })), ...songs];
}
