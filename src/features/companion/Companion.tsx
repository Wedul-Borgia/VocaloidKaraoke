import { ImportPanel } from "./ImportPanel";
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
    items,
    manage,
    select,
    close,
    error,
    busy,
  } = useCompanion(wide);
  const { hidden, marked, mini, hints, limit } = prefs;
  const [open, setOpen] = useState(false);
  const { size, trigger: react, play, voice, motionError } = useCompanionLayer();
  const input = useRef<HTMLInputElement>(null);
  const active = wide && model && !hidden;
  const current = !!model && saved?.model === model;
  const [editing, setEditing] = useState("");
  const [draft, setDraft] = useState("");
  const [deleting, setDeleting] = useState("");
  const title = current ? items.find(item => item.id === saved?.id)?.name : model?.name;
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
                {active ? title : "Live2D 练歌伴侣"}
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
                  <div className="partnerScales">
                    <label>模型高度 <output>{prefs.height}%</output>
                      <input aria-label="模型高度" type="range" min={20} max={80} step={5}
                        value={prefs.height} onChange={e => preferences({height: e.target.valueAsNumber})} />
                    </label>
                    <label>不透明度 <output>{prefs.opacity}%</output>
                      <input aria-label="不透明度" type="range" min={30} max={100} step={5}
                        value={prefs.opacity} onChange={e => preferences({opacity: e.target.valueAsNumber})} />
                    </label>
                    <button onClick={() => preferences({height: 50, opacity: 100})}>恢复默认大小和透明度</button>
                  </div>
                  <details className="partnerActions">
                    <summary>动作与口型 · {model.motions?.length ?? 0} 个本地动作</summary>
                    {!model.motions && <p>旧版模型未保存动作文件。请重新导入原压缩包，预览确认后再保存。</p>}
                    {model.motions?.map((motion, i) => (
                      <button className="companionPick" key={i} disabled={!size}
                        onClick={() => play("motion:" + i)}>预览 · {motion.name}</button>
                    ))}
                    {!!model.motions?.length && <button className="companionPick" onClick={() => play("motion:-1")}>停止动作</button>}
                    {motionError && <p role="alert">动作无法播放，请检查文件格式。</p>}
                    {(["clickAction", "rewardAction"] as const).map(key =>
                      <label key={key}>{key === "clickAction" ? "点击角色" : "练习成功"}
                        <select value={prefs[key]} onChange={e => preferences({[key]: e.target.value})}>
                          <option value="">{key === "clickAction" ? "轮换表情" : "默认反馈"}</option>
                          {available.map(name => <option key={name}>{name}</option>)}
                          {model.motions?.map((motion,i) => <option key={i} value={"motion:" + i}>{motion.name}</option>)}
                        </select>
                      </label>)}
                    <label>律动强度 · {prefs.rhythm}%
                      <input type="range" min={0} max={150} step={10} value={prefs.rhythm}
                        onChange={e => preferences({rhythm: e.target.valueAsNumber})}/>
                    </label>
                    <p>默认跟随歌词。开启后按麦克风音量控制口型，仅在本机分析，不录音。切换模型或离开标签页后自动关闭。</p>
                    <button className="companionPick" disabled={!size} onClick={voice.toggle}>
                      {voice.status === "on" ? "关闭麦克风口型" : voice.status === "pending" ? "取消麦克风请求" : "开启麦克风口型"}
                    </button>
                    {voice.status === "error" && <p role="alert">无法访问麦克风，请检查设备与权限。</p>}
                  </details>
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
                  {!current && (
                    <>
                      <p>
                        仅把渲染所需的文件和设置存到此浏览器，刷新后自动加载。
                      </p>
                      <button
                        className="companionPick"
                        disabled={busy || !size}
                        onClick={save}
                      >
                        <Bookmark />
                        记住此模型
                      </button>
                    </>
                  )}
                </>
              ) : null}
              {items.length > 0 && <section className="modelLibrary" aria-label="我的模型">
                <strong>我的模型 · {items.length}</strong>
                {current && active && <small>已记住此模型</small>}
                {items.map(item => (
                  <div className="companionSaved" key={item.id}>
                    {editing === item.id ? <>
                      <input autoFocus aria-label="模型名称" maxLength={40} value={draft} onChange={e => setDraft(e.target.value)} />
                      <button disabled={busy || !draft.trim()} onClick={() => {
                        void manage(item.id, "rename", draft.trim());
                        setEditing("");
                      }}>保存</button>
                      <button onClick={() => setEditing("")}>取消</button>
                    </> : deleting === item.id ? <>
                      <span>清除「{item.name}」的本机记忆？</span>
                      <button onClick={() => setDeleting("")}>取消</button>
                      <button disabled={busy} onClick={() => {
                        void manage(item.id, "delete");
                        setDeleting("");
                      }}>确认清除</button>
                    </> : <>
                      {current && active && item.id === saved?.id ? <span>使用中 · {item.name}</span> :
                        <button disabled={busy} onClick={() => {
                          void manage(item.id, "show");
                          setOpen(false);
                        }}>显示 {item.name}</button>}
                      <button disabled={busy} onClick={() => {
                        setEditing(item.id); setDraft(item.name); setDeleting("");
                      }}>重命名</button>
                      <button disabled={busy} aria-label={"清除记忆 " + item.name} onClick={() => {
                        setDeleting(item.id); setEditing("");
                      }}><Trash2 /></button>
                    </>}
                  </div>
                ))}
              </section>}
              <ImportPanel busy={busy} onModel={async files => {
                manual.current = true;
                await select(files);
              }} />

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
            title={current ? "隐藏伴侣，保留设置" : "关闭伴侣"}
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
