import { useConfirm } from "@/components/ui/confirm";
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import {
  applyAnalysis,
  splitWord,
  mergeWords,
  type Analysis,
  type Word,
} from "../../domain/reading/analysis.ts";
import {
  describe,
  grammar,
  inflection,
  type Token,
} from "../../domain/reading/study.ts";
import type { Line } from "../../domain/model.ts";

function initial(line: Line, tokens: Token[]): Analysis {
  if (line.analysis) return structuredClone(line.analysis);
  return {
    jp: line.jp,
    zh: line.zh,
    summary: "",
    structure: "",
    grammar: grammar(tokens).map(([a, b]) => [a, b]),
    words: tokens.map((t) => {
      const x = describe(t);
      return [
        x.surface,
        x.reading,
        x.base,
        x.pos,
        x.meaning,
        "",
        inflection(t),
      ];
    }),
  };
}
export function ReadingEditor({
  line,
  tokens,
  save,
  close,
}: {
  line: Line;
  tokens: Token[];
  save: (line: Line) => void;
  close: () => void;
}) {
  const ask = useConfirm();

  const ref = useRef<HTMLDialogElement>(null);
  const [draft, set] = useState(() => initial(line, tokens));
  const [index, pick] = useState(0),
    [cut, split] = useState(0),
    [err, warn] = useState("");
  const [history, record] = useState<Analysis[]>([]);
  const [dirty, mark] = useState(false);
  const [sync, toggle] = useState(true);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const word = draft.words[index];
  function update(values: Partial<Analysis>) {
    set({ ...draft, ...values });
    warn("");
    mark(true);
  }
  function select(i: number) {
    pick(i);
    split(0);
  }
  function splice(count: number, ...items: Word[]) {
    const words = draft.words.slice();
    words.splice(index, count, ...items);
    record([...history, draft]);
    update({ words });
    split(0);
  }
  async function cancel() {
    if (!dirty || (await ask("放弃本次修改", "放弃修改", "放弃本次精读修改？")))
      close();
  }
  function submit() {
    try {
      const changed = applyAnalysis(
        line,
        { ...draft, reviewed: true },
        true,
        sync,
      );
      save(changed);
      close();
    } catch (e) {
      for (const [i, w] of draft.words.entries()) {
        try {
          applyAnalysis(
            { ...line, jp: w[0] },
            { ...draft, jp: w[0], words: [w], grammar: [] },
          );
        } catch {
          select(i);
          break;
        }
      }
      warn((e as Error).message);
    }
  }
  const boundaries = Array.from(word[0]).slice(0, -1);
  return (
    <dialog
      className="readingEditor analysisDialog"
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        cancel();
      }}
    >
      <div className="row">
        <h3>编辑本句精读</h3>
        <button aria-label="关闭精读编辑" onClick={cancel}>
          <X />
        </button>
      </div>
      <p lang="ja" className="editSentence">
        {line.jp}
      </p>
      <div className="editReadingFields">
        <section>
          <b>分词与释义</b>
          <div className="segments" lang="ja">
            {draft.words.map((w, i) => (
              <button
                key={i}
                aria-pressed={index === i}
                className={index === i ? "active" : ""}
                onClick={() => select(i)}
              >
                {w[0].trim() || "空格"}
              </button>
            ))}
          </div>
          <div className="tools">
            {boundaries.length > 0 && (
              <>
                <select
                  aria-label="拆分位置"
                  value={cut}
                  onChange={(e) => split(Number(e.target.value))}
                >
                  <option value="0">选择拆分位置</option>
                  {boundaries.map((_, i) => {
                    const n = boundaries.slice(0, i + 1).join("").length;
                    return (
                      <option key={n} value={n}>
                        {word[0].slice(0, n)} ｜ {word[0].slice(n)}
                      </option>
                    );
                  })}
                </select>
                <button
                  disabled={!cut}
                  onClick={() => splice(1, ...splitWord(word, cut))}
                >
                  拆分
                </button>
              </>
            )}
            <button
              disabled={!draft.words[index + 1]}
              onClick={() =>
                splice(2, mergeWords(word, draft.words[index + 1]))
              }
            >
              合并右词
            </button>
            <button
              disabled={!history.length}
              onClick={() => {
                set(history.at(-1)!);
                record(history.slice(0, -1));
                select(0);
                warn("");
              }}
            >
              撤销分词
            </button>
          </div>
          <small>
            拆分后请补全两个词的读音、词性和释义。撤销分词会回到上次拆分或合并前的内容。
          </small>
          <div className="wordFields">
            {["读音", "原形", "词性", "常见释义", "本句含义", "变形过程"].map(
              (name, j) => (
                <label key={name}>
                  {name}
                  <input
                    value={word[j + 1]}
                    onChange={(e) => {
                      const next: Word = [...word];
                      next[j + 1] = e.target.value;
                      update({
                        words: draft.words.map((w, i) =>
                          i === index ? next : w,
                        ),
                      });
                    }}
                  />
                </label>
              ),
            )}
          </div>
          <label>
            <input
              type="checkbox"
              checked={sync}
              onChange={(e) => toggle(e.target.checked)}
            />{" "}
            同步字幕注音，保留手动、文件及整句假名
          </label>
        </section>
        <section>
          <b>整句精读</b>
          <label>
            参考译文
            <input
              value={draft.zh}
              onChange={(e) => update({ zh: e.target.value })}
            />
          </label>
          <label>
            句子结构
            <input
              value={draft.structure}
              onChange={(e) => update({ structure: e.target.value })}
            />
          </label>
          <label>
            上下文解释
            <textarea
              value={draft.summary}
              onChange={(e) => update({ summary: e.target.value })}
            />
          </label>
        </section>
        <section>
          <div className="row">
            <b>语法</b>
            <button
              onClick={() => update({ grammar: [...draft.grammar, ["", ""]] })}
            >
              添加语法
            </button>
          </div>
          {draft.grammar.map(([name, text], i) => (
            <div className="ruleEditor" key={i}>
              <input
                aria-label={"句型 " + (i + 1)}
                placeholder="句型"
                value={name}
                onChange={(e) =>
                  update({
                    grammar: draft.grammar.map((r, k) =>
                      i === k ? [e.target.value, text] : r,
                    ),
                  })
                }
              />
              <button
                aria-label={"删除语法 " + (i + 1)}
                onClick={() =>
                  update({ grammar: draft.grammar.filter((_, k) => i !== k) })
                }
              >
                <X size={15} />
              </button>
              <textarea
                aria-label={"语法说明 " + (i + 1)}
                placeholder="解释与例句"
                value={text}
                onChange={(e) =>
                  update({
                    grammar: draft.grammar.map((r, k) =>
                      i === k ? [name, e.target.value] : r,
                    ),
                  })
                }
              />
            </div>
          ))}
        </section>
      </div>
      <div className="editorFoot">
        {err && <p role="alert">{err}</p>}
        <button onClick={cancel}>取消</button>
        <button className="primary" onClick={submit}>
          保存修改
        </button>
      </div>
    </dialog>
  );
}
