import { useEffect, useMemo, useState, useRef } from "react";
import {
  LibraryWriter,
  type Snapshot,
  type LibraryRepository,
  type SaveIssue,
} from "../../domain/repository.ts";
import { libraryIndex } from "../../domain/library.ts";
import type { Song } from "../../domain/types.ts";
import { fetchCover } from "./Cover";

export function useLibrary(
  initial: Snapshot,
  repository: LibraryRepository,
  includeLines: boolean,
) {
  const [songs, set] = useState(initial.songs);
  const [failed, fail] = useState<SaveIssue>();
  const [outdated, setOutdated] = useState(false);
  useEffect(
    () => repository.onExternalChange?.(() => setOutdated(true)),
    [repository],
  );
  const [writer] = useState(() => new LibraryWriter(initial, repository, fail));
  const index = useMemo(
    () => libraryIndex(songs, includeLines),
    [songs, includeLines],
  );
  const latest = useRef(songs);
  const [coverStatus, status] = useState(""),
    [busyCover, fetching] = useState(false);
  const missing = useMemo(
    () => index.library.filter((s) => !s.cover && s.id !== "demo" && s.versions.some(v => !v.key.startsWith("local:"))),
    [index.library],
  );
  async function completeCovers() {
    fetching(true);
    const results = new Map<string, string>();
    try {
      for (const [i, s] of missing.entries()) {
        status("正在获取 " + (i + 1) + " / " + missing.length + " · " + s.name);
        for (const v of s.versions) {
          if (v.key.startsWith("local:")) continue;
          try {
            results.set(s.id, await fetchCover(v.key));
            break;
          } catch {
            continue;
          }
        }
      }
      let count = 0;
      const next = latest.current.map((s) => {
        const cover = results.get(s.id);
        if (s.cover || !cover) return s;
        count++;
        return { ...s, cover };
      });
      if (count && !(await update(next))) {
        status("封面尚未写入，请检查保存提示。");
        return;
      }
      status(
        "已补齐 " +
          count +
          " 首" +
          (missing.length > count
            ? "，另有 " +
              (missing.length - count) +
              " 首未获取，可编辑歌曲选择本地图片。"
            : "。"),
      );
    } finally {
      fetching(false);
    }
  }
  function addPractice(key: string, day: number, ms: number) {
    const current = latest.current;
    const s = current.find((s) => s.versions.some((v) => v.key === key));
    if (!s || ms <= 0) return;
    const versions = s.versions.map((v) =>
      v.key !== key
        ? v
        : {
            ...v,
            practiceMs: {
              ...v.practiceMs,
              [day]: Math.min(90000000, (v.practiceMs?.[day] ?? 0) + ms),
            },
          },
    );
    void update(
      current.map((item) => (item === s ? { ...s, versions } : item)),
    );
  }
  function position(key: string, t: number, entering = false) {
    const current = latest.current;
    const at = current.findIndex((s) => s.versions.some((v) => v.key === key));
    if (at < 0 || !Number.isFinite(t)) return;
    const song = current[at];
    const pos = Math.max(0, Math.round(t));
    const v = song.versions.find((v) => v.key === key)!;
    if (!entering && v.pos === pos) return;
    const next = current.slice();
    next[at] = {
      ...song,
      versions: song.versions.map((x) =>
        x === v ? { ...x, pos, visited: Date.now() } : x,
      ),
    };
    void update(next);
  }
  function update(next: Song[], resetIds: string[] = []) {
    latest.current = next;
    set(next);
    return writer.save(next, resetIds);
  }
  function change(song: Song) {
    const previous = latest.current.find((s) => s.id === song.id);
    if (!previous) return Promise.resolve(false);
    // An asynchronous edit may have captured the song before the last playback tick.
    const versions = song.versions.map((v) => {
      const saved = previous.versions.find((x) => x.key === v.key);
      return saved &&
        (saved.pos !== v.pos ||
          saved.visited !== v.visited ||
          saved.practiceMs !== v.practiceMs)
        ? {
            ...v,
            pos: saved.pos,
            visited: saved.visited,
            practiceMs: saved.practiceMs,
          }
        : v;
    });
    return update(
      latest.current.map((s) => (s === previous ? { ...song, versions } : s)),
    );
  }
  return {
    ...index,
    songs,
    failed,
    outdated,
    retry: () => writer.retry(),
    position,
    addPractice,
    change,
    update,
    missing,
    busyCover,
    coverStatus,
    completeCovers,
  };
}
