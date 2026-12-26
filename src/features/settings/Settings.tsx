import { toast } from "sonner";
import { Hint } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { Modal } from "../../components/Modal";
import { SegmentedControl } from "../../components/Controls";
import { useState, useId } from "react";
import { createPortal } from "react-dom";
import {
  Settings,
  KeyRound,
  Eye,
  EyeOff,
  Check,
  RotateCcw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { remembered, saveProfile, useProfile } from "./ai-profile";
import { useReadingLayout, type ReadingKey } from "./reading-layout";
import "./settings.css";

const sections = ["DeepSeek", "精读显示", "快捷键"];
const displayGroups: [string, [ReadingKey, string][]][] = [
  [
    "展开的内容",
    [
      ["sentence", "整句精读"],
      ["words", "单词解析"],
      ["grammar", "语法解析"],
    ],
  ],
  [
    "单词筛选",
    [
      ["hideParticles", "隐藏助词"],
      ["unlearned", "仅看未掌握"],
    ],
  ],
];
function ReadingSettings() {
  const { layout, toggle, reset, persisted } = useReadingLayout();
  return (
    <div className="readingSettings">
      <p className="prefNote" role="status">
        {persisted
          ? "更改立即生效，与学习模式同步。"
          : "本地存储不可用，偏好仅在当前页面生效。"}
      </p>
      {displayGroups.map(([name, options]) => (
        <fieldset key={name}>
          <legend>{name}</legend>
          {options.map(([key, title]) => (
            <label key={key}>
              {title}
              <input
                type="checkbox"
                checked={layout[key]}
                onChange={() => toggle(key)}
              />
            </label>
          ))}
        </fieldset>
      ))}
      <div className="modalActions">
        <Button onClick={reset}>
          <RotateCcw />
          恢复默认显示
        </Button>
      </div>
    </div>
  );
}
const shortcuts = [
  [
    "全局与列表",
    [
      ["快速切歌", "Ctrl / ⌘ + K"],
      ["选择歌曲或复习记录", "↑ ↓"],
      ["打开所选歌曲", "Enter"],
      ["切换分段选项", "← →"],
      ["清空搜索或关闭弹窗", "Esc"],
    ],
  ],
  [
    "练歌与学习",
    [
      ["播放或暂停", "空格"],
      ["上一句 / 下一句", "← →"],
      ["单句循环", "R"],
      ["假名 / 中文", "K / C"],
      ["全屏播放", "F"],
    ],
  ],
  [
    "编辑歌词",
    [
      ["搜索下一处 / 上一处", "Enter / Shift + Enter"],
      ["撤销 / 重做", "Ctrl + Z / Y"],
    ],
  ],
] as const;
function ShortcutGuide() {
  return (
    <div className="shortcutGuide">
      <p className="prefNote">输入文字或打开弹窗时，播放快捷键暂停响应。</p>
      {shortcuts.map(([title, items]) => (
        <section key={title}>
          <h3>{title}</h3>
          <dl>
            {items.map(([action, key]) => (
              <div key={action}>
                <dt>{action}</dt>
                <dd>
                  <kbd>{key}</kbd>
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}
function SettingsDialog({ close }: { close: () => void }) {
  const ask = useConfirm();
  const [profile] = useProfile("DeepSeek");
  const [section, select] = useState(0);
  const [error, warn] = useState("");
  const [remember, keep] = useState(remembered);
  const [model, choose] = useState(profile.model);
  const [secret, edit] = useState(profile.key);
  const [visible, reveal] = useState(false);
  const id = useId();
  const dirty =
    secret !== profile.key ||
    model !== profile.model ||
    remember !== remembered;
  async function dismiss() {
    reveal(false);
    if (
      !dirty ||
      (await ask(
        "放弃 DeepSeek 更改？",
        "放弃更改",
        "尚未保存的模型、密钥和保存方式将被丢弃。精读显示偏好不受影响。",
      ))
    )
      close();
  }
  function save(key: string) {
    try {
      saveProfile({ key, model: key ? model : profile.model }, remember);
      toast.success(
        !key
          ? "密钥已清除"
          : remember
            ? "设置已保存到此浏览器"
            : "设置仅在当前页面生效",
      );
      close();
    } catch {
      warn("本地存储不可用，设置未保存。请检查浏览器权限。");
    }
  }
  return (
    <Modal
      title="设置"
      icon={Settings}
      className="settingsDialog"
      closeLabel="关闭设置"
      close={dismiss}
      section={section}
      navigation={
        <SegmentedControl
          label="设置分类"
          className="prefTabs"
          options={sections}
          index={section}
          onSelect={(next) => {
            reveal(false);
            select(next);
          }}
        />
      }
    >
      {section === 1 ? (
        <ReadingSettings />
      ) : section === 2 ? (
        <ShortcutGuide />
      ) : (
        <form
          className="settingsForm"
          onSubmit={(e) => {
            e.preventDefault();
            if (!secret.trim()) return warn("请输入有效的 API Key。");
            save(secret.trim());
          }}
        >
          <div className="prefStatus">
            <div>
              <KeyRound />
              <strong>整曲 AI 解析</strong>
            </div>
            <small data-configured={!!profile.key}>
              {!profile.key
                ? "未配置"
                : remembered
                  ? "已存于此浏览器"
                  : "仅当前页面"}
            </small>
          </div>
          <label>
            模型
            <select
              name="model"
              value={model}
              onChange={(e) => choose(e.target.value)}
            >
              <option value="deepseek-flash">DeepSeek Flash</option>
              <option value="deepseek-v4-pro">DeepSeek V4 Pro</option>
            </select>
          </label>
          <div className="secretControl">
            <label htmlFor={id}>DeepSeek API Key</label>
            <div>
              <input
                id={id}
                name="secret"
                autoComplete="off"
                type={visible ? "text" : "password"}
                value={secret}
                spellCheck={false}
                required
                placeholder="输入 API Key"
                onChange={(e) => {
                  edit(e.target.value);
                  warn("");
                }}
              />
              <Button
                size="icon"
                variant="ghost"
                disabled={!secret}
                aria-label={visible ? "隐藏密钥" : "显示密钥"}
                onClick={() => reveal(!visible)}
              >
                {visible ? <EyeOff /> : <Eye />}
              </Button>
            </div>
          </div>
          <div className="prefPrivacy">
            <label className="remember">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => keep(e.target.checked)}
              />
              在此浏览器记住密钥和模型
            </label>
            <p>
              {remember
                ? "密钥以明文存储，同源脚本可读取。仅建议在私人设备使用。"
                : "保存后会删除浏览器中的副本，刷新或关闭页面即失效。"}
            </p>
          </div>
          <p className="prefNote">
            <ShieldCheck />
            密钥不写入曲库备份。保存设置不会发起解析请求。
          </p>
          {error && <small role="alert">{error}</small>}
          <div className="modalActions">
            {profile.key && (
              <Button
                className="clearProfile"
                variant="ghost"
                onClick={async () => {
                  reveal(false);
                  if (
                    await ask(
                      "清除 DeepSeek 密钥？",
                      "确认清除",
                      "将移除此页面及浏览器中保存的密钥。已保存的歌词和解析结果会保留。",
                    )
                  )
                    save("");
                }}
              >
                <Trash2 />
                清除密钥
              </Button>
            )}
            <Button type="submit" variant="primary">
              <Check />
              保存设置
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
export function SettingsButton({ inline = false }: { inline?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Hint text={inline ? "DeepSeek 设置" : "设置"}>
        <Button
          variant="secondary"
          size={inline ? "default" : "icon"}
          aria-label="设置"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen(true)}
        >
          <Settings />
          {inline ? "设置" : null}
        </Button>
      </Hint>
      {open &&
        createPortal(
          <SettingsDialog close={() => setOpen(false)} />,
          document.body,
        )}
    </>
  );
}
