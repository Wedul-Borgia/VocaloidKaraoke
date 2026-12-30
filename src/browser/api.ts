export type ChatTurn = { question: string; answer: string };
type StudyRequest = { key: string; model: string } & (
  | {
      mode: "companionChat";
      question: string;
      history: ChatTurn[];
      lyric?: string;
      word?: string;
    }
  | { mode: "deepRead"; prompt: string }
  | {
      provider: string;
      lines: string[];
      target?: string;
      offset?: number;
      review?: boolean;
    }
);

export function requestStudy(body: StudyRequest, signal?: AbortSignal) {
  return fetch("/api/study", {
    method: "POST",
    redirect: "error",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
}

export function requestCover(key: string) {
  return fetch("/api/cover?key=" + encodeURIComponent(key), {
    signal: AbortSignal.timeout(10000),
  });
}

export function requestDefinition(
  base: string,
  signal: AbortSignal,
  source = "有道",
) {
  return fetch("/api/dictionary", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ base, source }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
  });
}
