export type Token = [
  text: string,
  reading: string,
  lemma: string,
  pos: string,
  form: string,
  kind: string,
] & {
  detail?: { pos: string; meaning: string; context: string; form: string };
};
export type SavedTerm = {
  // Older records were always bookmarks. False stores only a line-specific meaning.
  bookmarked?: boolean;
  base: string;
  surface: string;
  reading: string;
  pos: string;
  meaning: string;
  learned: boolean;
  review?: { at: number; streak: number; misses: number };
};

export type Word = [string, string, string, string, string, string, string];
export type Analysis = {
  reviewed?: boolean;
  jp: string;
  zh: string;
  words: Word[];
  grammar: [string, string][];
  structure: string;
  summary: string;
};

export type Ruby = {
  start: number;
  end: number;
  reading: string;
  source: "file" | "manual" | "ai";
  beats?: number[];
};

export interface Line {
  ktvBreaks?: number[];
  analysis?: Analysis;
  ruby?: Ruby[];
  id: string;
  a: number;
  b: number;
  jp: string;
  cues?: [number, number][];
  kana: string;
  zh: string;
  note: string;
  grammar: string;
  word: boolean;
  terms?: SavedTerm[];
  understood?: boolean;
  memorized?: boolean;
  grade: string;
  date: number;
}
export interface Version {
  /** Playback only. Positive values show lyrics earlier. */
  lyricLeadMs?: number;
  key: string;
  url: string;
  label: string;
  pos: number;
  visited: number;
  /** Foreground practice time by local calendar day (days since epoch). */
  practiceMs?: Record<string, number>;
  lines: Line[];
}
export interface Entry {
  date: number;
  key: string;
  line: string;
  title: string;
  note: string;
  ref: string;
}
export interface Song {
  cover?: string;
  id: string;
  name: string;
  alias: string;
  author: string;
  singer: string;
  state: string;
  versions: Version[];
  history: Entry[];
}

export type VersionRef = { s: Song; v: Version };
export type LineRef = VersionRef & { l: Line };
