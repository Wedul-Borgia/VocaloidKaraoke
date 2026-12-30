import { ChatEntry } from "./CompanionChat";
import { useCompanionLayer } from "./CompanionProvider";
import { HomeDialogue, type HomeActions } from "./HomeDialogue";
import { useEffect, useRef, useState } from "react";
import {
  Sparkles,
  X,
  SlidersHorizontal,
  FolderOpen,
  Bookmark,
  Trash2,
} from "lucide-react";
import * as Popover from "@radix-ui/react-popover";
import type { DailyPlan } from "../../domain/daily";
import { reactions, type Reaction } from "./local";
import { useCompanion, useDesktop } from "./useCompanion";
import { practiceHint } from "./hints";

type HomeProps = {
  home: HomeActions;
  plan: DailyPlan;
  resume: boolean;
  onDaily: () => void;
};

export function Companion({ home, onDaily, plan, resume }: HomeProps) {
  const wide = useDesktop();
  const {
    model,
    prefs,
    preferences,
    saved,
    save,
    forget,
    showSaved,
    showBuiltin,
    select,
    close,
    error,
    busy,
  } = useCompanion(wide);
  const { hidden, marked, mini, hints, limit } = prefs;
  const [open, setOpen] = useState(false);
  const { size, trigger: react } = useCompanionLayer();
  const input = useRef<HTMLInputElement>(null);
  const active = wide && model && !hidden;
  const current = !!model && saved?.model === model;
  const available = reactions.filter((key) => model?.expressions[key]);
  useEffect(() => {
    if (!wide) setOpen(false);
  }, [wide]);
  const manual = useRef(false);
  useEffect(() => {
    if (wide && error && manual.current) setOpen(true);
  }, [wide, error]);
  function trigger(action: Reaction) {
    react(action);
    setOpen(false);
  }
  if (!wide) return null;
  return (
    <>
      {active && (
        <>
          {model.credits && (
            <small className="companionCredits">
              {model.credits.split(" · ").map((c) => (
                <span key={c}>{c}</span>
              ))}
            </small>
          )}
          {size > 0 && hints && (
            <HomeDialogue
              home={home}
              name={model.name}
              hint={practiceHint(plan, resume)}
              onDaily={onDaily}
              hide={() => preferences({ hints: false })}
              react={() => {
                if (model.expressions.前倾) trigger("前倾");
              }}
            />
          )}
        </>
      )}
      <div className="companionControls" data-active={!!active}>
        {active && (
          <ChatEntry
            place="home"
            react={() => {
              if (model.expressions.脸红) trigger("脸红");
            }}
          />
        )}
        <input
          type="file"
          hidden
          multiple
          {...{ webkitdirectory: "" }}
          ref={input}
          aria-label="选择 Live2D 文件夹"
          onChange={(e) => {
            const files = Array.from(e.currentTarget.files ?? []);
            e.currentTarget.value = "";
            if (files.length) {
              manual.current = true;
              setOpen(false);
              void select(files);
            }
          }}
        />
        <Popover.Root
          open={open}
          onOpenChange={(v) => {
            manual.current = true;
            setOpen(v);
          }}
        >
          <Popover.Trigger
            className="companionButton"
            aria-label="练歌伴侣"
            title="练歌伴侣"
          >
            {active ? (
              <SlidersHorizontal />
            ) : (
              <>
                <Sparkles />
                练歌伴侣
              </>
            )}
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content
              className="companionPanel"
              side="bottom"
              align="end"
              sideOffset={8}
              collisionPadding={16}
              aria-label="练歌伴侣设置"
            >
              <strong>
                {active
                  ? model.builtin
                    ? "Miku · 内置伴侣"
                    : model.name
                  : "Live2D 练歌伴侣"}
              </strong>
              {error && <p role="alert">{error}</p>}
              {active ? (
                <>
                  <p>
                    {size
                      ? "贴图约 " +
                        Math.round(size / 1048576) +
                        " MiB · " +
                        (available.length
                          ? "拖动移位，点击换动作"
                          : "移动鼠标互动")
                      : "正在加载…"}
                  </p>
                  {!!available.length && (
                    <div
                      className="companionLevels"
                      role="group"
                      aria-label="角色动作"
                    >
                      {available.map((key) => (
                        <button
                          key={key}
                          disabled={!size}
                          onClick={() => trigger(key)}
                        >
                          {key}
                        </button>
                      ))}
                    </div>
                  )}
                  <div
                    className="companionLevels"
                    role="group"
                    aria-label="贴图质量"
                  >
                    {[1024, 2048, 4096].map((n, i) => (
                      <button
                        key={n}
                        disabled={!size || busy}
                        aria-pressed={n === limit}
                        onClick={() => {
                          if (n !== limit) {
                            preferences({ limit: n });
                            setOpen(false);
                          }
                        }}
                      >
                        {["省显存", "均衡", "高清"][i]}
                      </button>
                    ))}
                  </div>
                  <div className="companionOptions">
                    {model.expressions.Q版 && (
                      <label>
                        <input
                          type="checkbox"
                          disabled={busy}
                          checked={mini}
                          onChange={(e) =>
                            preferences({ mini: e.target.checked })
                          }
                        />
                        Q 版
                      </label>
                    )}
                    <label>
                      <input
                        type="checkbox"
                        disabled={busy}
                        checked={hints}
                        onChange={(e) =>
                          preferences({ hints: e.target.checked })
                        }
                      />
                      练习提示
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        disabled={busy}
                        checked={prefs.feedback !== false}
                        onChange={(e) =>
                          preferences({ feedback: e.target.checked })
                        }
                      />
                      练习反馈
                    </label>
                    {model.expressions.水印 && (
                      <label>
                        <input
                          type="checkbox"
                          disabled={busy}
                          checked={marked}
                          onChange={(e) =>
                            preferences({ marked: e.target.checked })
                          }
                        />
                        显示模型水印
                      </label>
                    )}
                  </div>
                  {(prefs.position || prefs.dock) && (
                    <button
                      className="companionPick"
                      onClick={() =>
                        preferences({ position: null, dock: null })
                      }
                    >
                      恢复默认位置
                    </button>
                  )}
                  {!current && !model.builtin && (
                    <>
                      <p>
                        仅把渲染所需的文件和设置存到此浏览器，刷新后自动加载。
                        {saved && "将替换已记住的模型。"}
                      </p>
                      <button
                        className="companionPick"
                        disabled={busy || !size}
                        onClick={save}
                      >
                        <Bookmark />
                        {saved ? "替换已记住的模型" : "记住此模型"}
                      </button>
                    </>
                  )}
                </>
              ) : (
                !saved && (
                  <p>
                    {busy
                      ? "正在加载内置伴侣…"
                      : "可直接显示内置 Miku，也可选择其他本地模型。"}
                  </p>
                )
              )}
              {(!active || !model.builtin) && (
                <button
                  className="companionPick"
                  disabled={busy}
                  onClick={() => {
                    void showBuiltin();
                    setOpen(false);
                  }}
                >
                  显示内置 Miku
                </button>
              )}
              {saved && (
                <div className="companionSaved">
                  {current && active ? (
                    <span>已记住此模型</span>
                  ) : (
                    <button
                      disabled={busy}
                      onClick={() => {
                        showSaved();
                        setOpen(false);
                      }}
                    >
                      显示 {saved.model.name}
                    </button>
                  )}
                  <button disabled={busy} onClick={forget}>
                    <Trash2 />
                    清除记忆
                  </button>
                </div>
              )}
              <button
                className="companionPick"
                disabled={busy}
                onClick={() => input.current?.click()}
              >
                <FolderOpen />
                {active || saved ? "更换模型" : "选择模型文件夹"}
              </button>
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
        {active && (
          <button
            className="companionButton"
            title={current || model.builtin ? "隐藏伴侣，保留设置" : "关闭伴侣"}
            aria-label="关闭练歌伴侣"
            disabled={busy}
            onClick={close}
          >
            <X />
          </button>
        )}
      </div>
    </>
  );
}
