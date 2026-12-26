import type { Song, Line } from "../domain/types.ts";
import { serialize } from "../domain/lyrics/lyrics.ts";
export function backup(songs: Song[]) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify({ version: 1, songs }, null, 2)], {
      type: "application/json",
    }),
  );
  a.download = "uta-note-" + new Date().toISOString().slice(0, 10) + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export function download(name: string, rows: Line[], raw?: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([raw ?? serialize(rows)], { type: "text/plain;charset=utf-8" }),
  );
  a.download = name.replace(/[\\/:*?"<>|]/g, "_") + ".lrc";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
