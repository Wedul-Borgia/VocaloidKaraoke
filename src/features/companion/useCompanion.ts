import { builtinMiku } from "./builtin";
import { useEffect, useState, useSyncExternalStore } from "react";
import { ModelError, readModel, type LocalModel } from "./local";
import {
  defaults,
  prefersBuiltin,
  builtinPreferences,
  saveBuiltin,
  recall,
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
  saved: Saved | null;
  busy: boolean;
  error: string;
};
const initial: Session = {
  model: null,
  prefs: defaults,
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
async function loadDefaultModel(show: boolean) {
  const prefs = builtinPreferences();
  if (!show && prefs.hidden) {
    patch({ prefs });
    return;
  }
  const model = await builtinMiku();
  patch({ model, prefs: { ...prefs, hidden: false }, error: "" });
  if (show) {
    preferences({ hidden: false });
    if (state.saved)
      try {
        saveDisplay(state.saved.id, state.saved.preferences, true);
      } catch {
        patch({ error: "选择仅在本次有效。" });
      }
  }
}
function restore() {
  if (restoring) return;
  patch({ busy: true });
  restoring = recall()
    .catch(() => null)
    .then(async (saved) => {
      if (saved) {
        patch({ saved });
        if (!prefersBuiltin(saved.id)) {
          patch({ model: saved.model, prefs: saved.preferences });
          return;
        }
      }
      await loadDefaultModel(false);
    })
    .catch((e) =>
      patch({
        error:
          e instanceof ModelError
            ? e.message
            : "无法载入内置 Miku，可重试或选择其他模型。",
      }),
    )
    .finally(() => patch({ busy: false }));
}
async function showBuiltin() {
  if (state.busy) return;
  patch({ busy: true, error: "" });
  try {
    await loadDefaultModel(true);
  } catch (e) {
    patch({
      error:
        e instanceof ModelError
          ? e.message
          : "无法载入内置 Miku，请检查本机模型资源。",
    });
  } finally {
    patch({ busy: false });
  }
}
function preferences(values: Partial<Preferences>) {
  const prefs = { ...state.prefs, ...values };
  const saved = state.saved;
  if (state.model?.builtin) {
    patch({ prefs });
    try {
      saveBuiltin(prefs);
    } catch {
      patch({ error: "显示设置仅在本次有效。" });
    }
  } else if (saved && saved.model === state.model) {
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
    const saved = await remember(model, prefs);
    patch({ saved });
    preferences({});
  } catch {
    patch({
      error: "本机保存失败，请检查浏览器存储权限和剩余空间。仍可临时使用。",
    });
  } finally {
    patch({ busy: false });
  }
}
async function forget() {
  const { saved } = state;
  if (!saved || state.busy) return;
  patch({ busy: true, error: "" });
  try {
    await forgetModel(saved.id);
    patch({
      saved: null,
      ...(state.model === saved.model && state.prefs.hidden
        ? { model: null, prefs: defaults }
        : {}),
    });
  } catch {
    patch({ error: "未能清除记忆，请刷新后重试。" });
  } finally {
    patch({ busy: false });
  }
}
function showSaved() {
  if (state.saved) {
    patch({
      model: state.saved.model,
      prefs: state.saved.preferences,
      error: "",
    });
    preferences({ hidden: false });
  }
}
function close() {
  if (state.model?.builtin || state.saved?.model === state.model)
    preferences({ hidden: true });
  else patch({ model: null, prefs: defaults });
}
function failed(error: unknown) {
  if (state.model?.builtin) patch({ model: null });
  else close();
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
    forget,
    showSaved,
    showBuiltin,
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
