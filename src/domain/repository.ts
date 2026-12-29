import type { Song, Version } from "./types.ts";

export type Snapshot = { songs: Song[]; revisions: Map<string, number> };
export type Progress = Pick<
  Version,
  "key" | "pos" | "visited" | "practiceMs"
> & {
  songId: string;
};
export type SongWrite = {
  song: Song;
  expected: number;
  resetProgress: boolean;
};
export type Changes = {
  songs: SongWrite[];
  progress: Progress[];
  order?: { before: string[]; after: string[] };
};

export interface LibraryRepository {
  load(onBlocked?: () => void): Promise<Snapshot>;
  commit(changes: Changes): Promise<void>;
  onExternalChange?(notify: () => void): () => void;
}
export class LibraryConflict extends Error {}
export type SaveIssue = "conflict" | "storage";

// React updates are immutable. Never inspect or serialize individual lyrics on a playback tick.
function changedContent(a: Song, b: Song) {
  if (a.versions.length !== b.versions.length) return true;
  const { versions: av, ...left } = a,
    { versions: bv, ...right } = b;
  if (!shallowEqual(left, right)) return true;
  return av.some((v, i) => {
    if (v === bv[i]) return false;
    const { pos: _p, visited: _t, practiceMs: _m, ...old } = v;
    const { pos: _q, visited: _u, practiceMs: _n, ...next } = bv[i];
    return !shallowEqual(old, next);
  });
}
function shallowEqual<T extends object>(a: T, b: T) {
  const keys = Object.keys(a) as (keyof T)[];
  return (
    keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k])
  );
}

export function changesSince(
  snapshot: Snapshot,
  next: Song[],
  reset: ReadonlySet<string>,
): Changes {
  const old = new Map(snapshot.songs.map((s) => [s.id, s]));
  const changes: Changes = { songs: [], progress: [] };
  if (
    next.length !== old.size ||
    next.some((s, i) => snapshot.songs[i]?.id !== s.id)
  ) {
    const ids = new Set(next.map((s) => s.id));
    if (
      next.length < old.size ||
      ids.size !== next.length ||
      [...old.keys()].some((id) => !ids.has(id))
    )
      throw Error("Unexpected removal or duplicate song");
    changes.order = { before: [...old.keys()], after: next.map((s) => s.id) };
  }
  for (const song of next) {
    const previous = old.get(song.id);
    const resetProgress = !previous || reset.has(song.id);
    if (song === previous && !resetProgress) continue;
    if (!previous || resetProgress || changedContent(previous, song)) {
      changes.songs.push({
        song,
        expected: snapshot.revisions.get(song.id) ?? 0,
        resetProgress,
      });
    }
    for (const { key, pos, visited, practiceMs } of song.versions) {
      const before = previous?.versions.find((v) => v.key === key);
      if (
        resetProgress ||
        !before ||
        pos !== before.pos ||
        visited !== before.visited ||
        practiceMs !== before.practiceMs
      )
        changes.progress.push({
          songId: song.id,
          key,
          pos,
          visited,
          ...(practiceMs ? { practiceMs } : {}),
        });
    }
  }
  return changes;
}

// One in-flight transaction, one coalesced snapshot. The baseline only advances after commit.
export class LibraryWriter {
  private saved: Snapshot;
  private pending?: Song[];
  private resets = new Set<string>();
  private waiters: ((ok: boolean) => void)[] = [];
  private writing = false;
  private issue?: SaveIssue;
  private repository: LibraryRepository;
  private report: (issue?: SaveIssue) => void;
  constructor(
    initial: Snapshot,
    repository: LibraryRepository,
    report: (issue?: SaveIssue) => void,
  ) {
    this.saved = {
      songs: initial.songs,
      revisions: new Map(initial.revisions),
    };
    this.repository = repository;
    this.report = report;
  }
  save(next: Song[], resetIds: string[] = []): Promise<boolean> {
    this.pending = next;
    for (const id of resetIds) this.resets.add(id);
    if (this.issue) return Promise.resolve(false);
    const done = new Promise<boolean>((resolve) => this.waiters.push(resolve));
    if (!this.writing) void this.flush();
    return done;
  }
  retry() {
    if (this.issue !== "storage" || !this.pending)
      return Promise.resolve(false);
    this.issue = undefined;
    return this.save(this.pending);
  }
  private async flush() {
    this.writing = true;
    while (this.pending) {
      const next = this.pending,
        reset = this.resets,
        waiters = this.waiters;
      this.pending = undefined;
      this.resets = new Set();
      this.waiters = [];
      try {
        const changes = changesSince(this.saved, next, reset);
        if (changes.songs.length || changes.progress.length || changes.order)
          await this.repository.commit(changes);
        this.saved.songs = next;
        for (const { song, expected } of changes.songs)
          this.saved.revisions.set(song.id, expected + 1);
        this.report();
        for (const done of waiters) done(true);
      } catch (error) {
        this.pending ??= next;
        for (const id of reset) this.resets.add(id);
        this.issue = error instanceof LibraryConflict ? "conflict" : "storage";
        this.report(this.issue);
        for (const done of [...waiters, ...this.waiters]) done(false);
        this.waiters = [];
        break;
      }
    }
    this.writing = false;
  }
}
