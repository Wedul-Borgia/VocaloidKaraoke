import type { LocalModel } from "./local";

export const defaults = {
  limit: 2048,
  marked: true,
  mini: false,
  hints: true,
  hidden: false,
  stage: "right" as "left" | "right" | "off",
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
export function saveDisplay(id: string, preferences: Preferences) {
  localStorage.setItem(key, JSON.stringify({ id, preferences }));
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
          preferences: display?.id === id ? display.preferences : preferences,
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
