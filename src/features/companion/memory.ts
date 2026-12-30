import { clampPosition } from "./position";
import type { LocalModel } from "./local";

export type Position = { x: number; y: number };
export const defaults = {
  limit: 2048,
  marked: true,
  mini: false,
  hints: true,
  feedback: true,
  position: null as Position | null,
  dock: null as "left" | "right" | null,
  hidden: false,
  stageHidden: false,
};
export type Preferences = typeof defaults;
export type Saved = { model: LocalModel; preferences: Preferences; id: string };

// Separate from the song library, its revision counter and JSON exports.
async function access<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore, finish: (result: T) => void) => void,
) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("uta-note-companion", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("companion");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      let result: T;
      const tx = db.transaction("companion", mode);
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error);
      run(tx.objectStore("companion"), (value) => {
        result = value;
      });
    });
  } finally {
    db.close();
  }
}

// Preference changes must survive a reload immediately after closing the companion.
// Only a random model ID and small display settings go to synchronous storage.
const key = "uta-note:companion-display";
function readDisplay() {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}
const builtinKey = "uta-note:miku-display";
// Older releases stored offsets relative to the home banner and video.
function restorePreferences(
  saved:
    | (Partial<Preferences> & {
        stage?: "left" | "right" | "off";
        homePosition?: Position;
        stagePosition?: Position;
      })
    | null,
): Preferences {
  const { homePosition, stagePosition, stage, ...prefs } = saved ?? {};
  const pos = prefs.position ?? homePosition ?? stagePosition;
  return {
    ...defaults,
    ...prefs,
    dock: prefs.dock ?? (stage === "left" ? "left" : null),
    stageHidden: prefs.stageHidden ?? stage === "off",
    position:
      pos && Number.isFinite(pos.x) && Number.isFinite(pos.y)
        ? clampPosition(pos)
        : null,
  };
}
export function builtinPreferences(): Preferences {
  try {
    return restorePreferences(
      JSON.parse(localStorage.getItem(builtinKey) ?? "null"),
    );
  } catch {
    return defaults;
  }
}
export function saveBuiltin(preferences: Preferences) {
  localStorage.setItem(builtinKey, JSON.stringify(preferences));
}
export function prefersBuiltin(id: string) {
  const display = readDisplay();
  return display?.id === id && display.builtin === true;
}
export function saveDisplay(
  id: string,
  preferences: Preferences,
  builtin = false,
) {
  localStorage.setItem(key, JSON.stringify({ id, preferences, builtin }));
}
export function recall() {
  return access<Saved | null>("readonly", (store, finish) => {
    const info = store.get("info");
    info.onsuccess = () => {
      if (!info.result) return finish(null);
      const files = store.get("model");
      files.onsuccess = () => {
        const display = readDisplay();
        const { id, preferences } = info.result;
        finish({
          id,
          model: files.result,
          preferences: restorePreferences(
            display?.id === id ? display.preferences : preferences,
          ),
        });
      };
    };
  });
}
export function remember(model: LocalModel, preferences: Preferences) {
  const id = crypto.randomUUID();
  return access<Saved>("readwrite", (store, finish) => {
    store.put(model, "model");
    store.put({ preferences, id }, "info");
    finish({ model, preferences, id });
  });
}
export async function forgetModel(id: string) {
  await access<void>("readwrite", (store) => {
    const info = store.get("info");
    info.onsuccess = () => {
      // An older tab must never replace or erase a newly selected model.
      if (info.result?.id !== id) {
        store.transaction.abort();
        return;
      }
      store.clear();
    };
  });
  if (readDisplay()?.id === id) localStorage.removeItem(key);
}
