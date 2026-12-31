import { useEffect, useState, useSyncExternalStore } from "react";
import { ModelError, readModel, type LocalModel } from "./local";
import {
  defaults,
  recall, library, renameModel, type LibraryItem,
  remember,
  saveDisplay,
  forgetModel,
  type Preferences,
  type Saved,
} from "./memory";

// Survive home/room navigation without retaining a renderer or duplicating reads.
type Session = {
  model: LocalModel | null;
  prefs: Preferences;
  items: LibraryItem[];
  saved: Saved | null;
  busy: boolean;
  error: string;
};
const initial: Session = {
  model: null,
  prefs: defaults,
  items: [],
  saved: null,
  busy: false,
  error: "",
};
let state = initial;
const subscribers = new Set<() => void>();
function subscribe(fn: () => void) {
  subscribers.add(fn);
  return () => {
    subscribers.delete(fn);
  };
}
function patch(values: Partial<Session>) {
  state = { ...state, ...values };
  for (const fn of subscribers) fn();
}
let restoring: Promise<void> | undefined;
export async function refreshModelLibrary() {
  patch({ items: await library() });
}
function restore() {
  if (restoring) return;
  patch({ busy: true });
  restoring = library().then(items => { patch({items}); return recall(items); }).then(saved => {
    if (saved) patch({ saved, model: saved.model, prefs: saved.preferences });
  }).catch(() => patch({error:"无法读取本机模型，请重新导入。"}))
    .finally(() => patch({ busy: false }));
}
function preferences(values: Partial<Preferences>) {
  const prefs = { ...state.prefs, ...values };
  const saved = state.saved;
  if (saved && saved.model === state.model) {
    patch({ prefs, saved: { ...saved, preferences: prefs } });
    try {
      saveDisplay(saved.id, prefs);
    } catch {
      patch({ error: "本次设置仅在当前标签页生效，请检查浏览器存储权限。" });
    }
  } else patch({ prefs });
}
async function select(files: File[]) {
  await restoring;
  if (!files.length || state.busy) return;
  patch({ busy: true, error: "" });
  try {
    const model = await readModel(files);
    patch({ model, prefs: defaults });
  } catch (e) {
    patch({
      error: e instanceof ModelError ? e.message : "请选择完整的模型文件夹。",
    });
  } finally {
    patch({ busy: false });
  }
}
async function save() {
  const { model, prefs } = state;
  if (!model || state.busy) return;
  patch({ busy: true, error: "" });
  try {
    let name = model.name;
    for (let n = 2; state.items.some(item => item.name === name); n++)
      name = model.name + " (" + n + ")";
    const saved = await remember(model, prefs, name);
    patch({ saved, items: [...state.items, {id: saved.id, name}] });
    preferences({});
  } catch {
    patch({
      error: "本机保存失败，请检查浏览器存储权限和剩余空间。仍可临时使用。",
    });
  } finally {
    patch({ busy: false });
  }
}
async function manage(id: string, action: "show" | "delete" | "rename", name = "") {
  if (state.busy) return;
  patch({ busy: true, error: "" });
  try {
    if (action === "delete") {
      await forgetModel(id);
      const current = state.saved?.id === id;
      patch({
        items: state.items.filter(item => item.id !== id),
        ...(current ? { saved: null } : {}),
        ...(current && state.prefs.hidden && state.model === state.saved?.model ? {model: null, prefs: defaults} : {}),
      });
    } else if (action === "rename") {
      if (!name || state.items.some(item => item.id !== id && item.name === name))
        return patch({ error: "请输入不重复的模型名称。" });
      await renameModel(id, name);
      patch({items: state.items.map(item => item.id === id ? {...item, name} : item)});
    } else {
      const saved = await recall(state.items, id);
      if (!saved) return;
      patch({saved, model: saved.model, prefs: saved.preferences});
      preferences({hidden: false});
    }
  } catch {
    patch({error: "模型操作失败，请刷新后重试。"});
  } finally {
    patch({busy: false});
  }
}
function close() {
  if (state.saved?.model === state.model)
    preferences({ hidden: true });
  else patch({ model: null, prefs: defaults });
}
function failed(error: unknown) {
  close();
  patch({
    error:
      error instanceof ModelError
        ? error.message
        : "模型加载失败，请检查模型版本、贴图及硬件加速。",
  });
}
export function useCompanion(wide: boolean) {
  const session = useSyncExternalStore(
    subscribe,
    () => state,
    () => initial,
  );
  useEffect(() => {
    if (wide) restore();
  }, [wide]);
  return {
    ...session,
    select,
    save,
    manage,
    preferences,
    close,
    failed,
  };
}

export function useDesktop() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const media = matchMedia("(min-width: 961px)");
    const change = () => setWide(media.matches);
    change();
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  return wide;
}
