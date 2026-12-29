import { useEffect, useRef, useState } from "react";
import {
  Sparkles,
  X,
  SlidersHorizontal,
  FolderOpen,
  ArrowRight,
  Bookmark,
  Trash2,
} from "lucide-react";
import * as Popover from "@radix-ui/react-popover";
import type { DailyPlan } from "../../domain/daily";
import { reactions, type Reaction } from "./local";
import { useCompanion } from "./useCompanion";
import { practiceHint } from "./hints";
import "./companion.css";

const desktop = "(min-width: 961px)";
export function Companion({
  plan,
  resume,
  onDaily,
}: {
  plan: DailyPlan;
  resume: boolean;
  onDaily: () => void;
}) {
  const [wide, setWide] = useState(false);
  const {
    model,
    prefs,
    preferences,
    saved,
    save,
    forget,
    showSaved,
    select,
    close,
    error,
    failed,
    busy,
  } = useCompanion(wide);
  const { hidden, marked, mini, hints, limit } = prefs;
  const [open, setOpen] = useState(false);
  const [size, setSize] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const index = useRef(0);
  const active = wide && model && !hidden;
  const current = !!model && saved?.model === model;
  const available = reactions.filter((key) => model?.expressions[key]);
  const hint = practiceHint(plan, resume);
  useEffect(() => {
    const media = matchMedia(desktop);
    const change = () => {
      setWide(media.matches);
      if (!media.matches) setOpen(false);
    };
    change();
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  useEffect(() => {
    if (wide && error) setOpen(true);
  }, [wide, error]);
  useEffect(() => {
    setSize(0);
    index.current = 0;
    const node = canvas.current;
    if (!node || !model || !active) return;
    const controller = new AbortController();
    const fail = (e: unknown) => {
      if (!controller.signal.aborted) {
        controller.abort();
        failed(e);
      }
    };
    import("./render")
      .then(({ render }) =>
        render(node, { model, limit }, controller.signal, setSize, fail),
      )
      .catch(fail);
    return () => controller.abort();
  }, [active, model, limit, failed]);
  function trigger(action: Reaction) {
    if (!size || !action) return;
    index.current = (available.indexOf(action) + 1) % available.length;
    canvas.current?.dispatchEvent(
      new CustomEvent("companion-reaction", { detail: action }),
    );
    setOpen(false);
  }
  if (!wide) return null;
  return (
    <>
      {active && (
        <>
          <div className="companionStage">
            <canvas
              ref={canvas}
              key={model.token + limit}
              data-watermark={marked}
              data-ready={!!size}
              data-mini={mini}
              role={available.length ? "button" : undefined}
              tabIndex={available.length ? 0 : undefined}
              aria-label="Live2D 练歌伴侣"
              title={available.length ? "点击切换动作" : undefined}
              onClick={() => trigger(available[index.current])}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  if (!e.repeat) e.currentTarget.click();
                }
              }}
            />
            {!size && <span role="status">正在加载伴侣…</span>}
            {model.credits && (
              <small>
                {model.credits.split(" · ").map((c) => (
                  <span key={c}>{c}</span>
                ))}
              </small>
            )}
          </div>
          {size > 0 && hints && (
            <aside className="companionHint" aria-label="练习提示">
              <button
                className="dismissHint"
                aria-label="隐藏练习提示"
                onClick={() => preferences({ hints: false })}
              >
                <X />
              </button>
              <strong>
                <Sparkles />
                {model.name}
              </strong>
              <p>{hint.text}</p>
              {hint.start && (
                <button className="startHint" onClick={onDaily}>
                  一起复习
                  <ArrowRight />
                </button>
              )}
            </aside>
          )}
        </>
      )}
      <div className="companionControls">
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
              setOpen(false);
              void select(files);
            }
          }}
        />
        <Popover.Root open={open} onOpenChange={setOpen}>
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
              <strong>{active ? model.name : "Live2D 练歌伴侣"}</strong>
              {error && <p role="alert">{error}</p>}
              {active ? (
                <>
                  <p>
                    {size
                      ? "贴图约 " +
                        Math.round(size / 1048576) +
                        " MiB · " +
                        (available.length ? "点击角色轮换动作" : "移动鼠标互动")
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
                            setSize(0);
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
                  {!current && (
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
                    请选择已解压的模型文件夹，包含 .model3.json
                    和贴图。只在本机读取，默认不保存。
                  </p>
                )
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
            title={current ? "隐藏伴侣，保留记忆" : "关闭伴侣"}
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
