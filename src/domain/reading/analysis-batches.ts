import {
  parseAnalysis,
  prepareAnalysisJson,
  repeatSuggestions,
  type Analysis,
} from "./analysis.ts";
import type { Line } from "../model.ts";

export function planBatch(
  lines: Line[],
  requested: number[],
  staged: Map<string, Analysis>,
  reuse: boolean,
  size: number,
) {
  const available = reuse
    ? repeatSuggestions(lines, staged)
    : new Map<string, Analysis>();
  const seen = new Set<string>();
  const known = new Set(
    lines.filter((l) => l.analysis || staged.has(l.id)).map((l) => l.jp),
  );
  const pending: number[] = [];
  let duplicates = 0;
  for (const n of requested) {
    const line = lines[n - 1];
    if (staged.has(line.id)) continue;
    // Conflicting explanations need a separate answer for each occurrence.
    if (
      reuse &&
      !line.analysis &&
      (available.has(line.id) || (!known.has(line.jp) && seen.has(line.jp)))
    ) {
      duplicates++;
      continue;
    }
    seen.add(line.jp);
    pending.push(n);
  }
  return {
    pending,
    duplicates,
    target: size ? pending.slice(0, size) : pending,
  };
}

// Only recover closed objects at the outer array level. Never complete a
// partial sentence, or treat nested word/grammar entries as new sentences.
export function recoverRows(text: string) {
  const prefix = /^\s*(?:\x60{3}(?:json)?\s*)?(?:\{\s*"lines"\s*:\s*)?\[/i.exec(
    text,
  );
  if (!prefix) return [];
  const rows: unknown[] = [];
  let start = prefix[0].length,
    level = 0,
    quoted = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === "\\") i++;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === "{" || c === "[") level++;
    else if (c === "}" || c === "]") {
      if (level <= 0) break;
      if (--level === 0) {
        try {
          const row = JSON.parse(
            prepareAnalysisJson(text.slice(start, i + 1)).json,
          );
          if (!row || typeof row !== "object" || Array.isArray(row)) break;
          rows.push(row);
        } catch {
          break;
        }
        start = i + 1;
      }
    } else if (!level && c === ",") start = i + 1;
  }
  return rows;
}

export function mergeRepairs(
  lines: Line[],
  original: unknown[],
  missing: number[],
  raw: string,
) {
  const result = parseAnalysis(raw, lines);
  if (result.errors.length) throw Error(result.errors[0].message);
  const allowed = new Set(missing);
  const replaced = new Set<number>();
  for (const id of result.good.keys()) {
    const n = lines.findIndex((l) => l.id === id) + 1;
    if (!allowed.has(n))
      throw Error("第 " + n + " 句不在本次补答范围，未改动原预览。");
    replaced.add(n);
  }
  const rest = original.filter(
    (row) => !replaced.has((row as { n: number })?.n),
  );
  return JSON.stringify({ lines: [...rest, ...result.rows] }, null, 2);
}

export function restoreDraft(raw: string, lines: Line[]) {
  const data = JSON.parse(raw);
  if (!Array.isArray(data.rows) || !data.rows.length) throw Error("暂存为空");
  const rows = data.rows.map((row: { id: string; analysis: Analysis }) => ({
    ...row.analysis,
    n: lines.findIndex((l) => l.id === row.id) + 1,
  }));
  const result = parseAnalysis(JSON.stringify({ lines: rows }), lines);
  return result.good;
}
