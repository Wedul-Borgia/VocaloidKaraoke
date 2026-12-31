import { disk, rpc, readItem, writeItems } from "../../browser/disk";
import { clampPosition } from "./position";
import type { LocalModel } from "./local";

export type Position = { x: number; y: number };
export const defaults = {
  limit: 2048,
  height: 50,
  clickAction: "",
  rewardAction: "",
  rhythm: 100,
  opacity: 100,
  marked: false,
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
    height: Math.min(80, Math.max(20, Number(prefs.height) || 50)),
    opacity: Math.min(100, Math.max(30, Number(prefs.opacity) || 100)),
    dock: prefs.dock ?? (stage === "left" ? "left" : null),
    stageHidden: prefs.stageHidden ?? stage === "off",
    position:
      pos && Number.isFinite(pos.x) && Number.isFinite(pos.y)
        ? clampPosition(pos)
        : null,
  };
}
export type LibraryItem = { id: string; name: string };
type Info = LibraryItem & { preferences: Preferences };
const infoKey = (id: string) => "info:" + id;
const fileKey = (id: string) => "model:" + id;

export function saveDisplay(id: string, preferences: Preferences) {
  localStorage.setItem(key + ":" + id, JSON.stringify(preferences));
  localStorage.setItem(key, JSON.stringify({ id, preferences }));
}

// Move the single-model record atomically. Subsequent listings read metadata only.
export function library() {
  if (disk) return rpc<LibraryItem[]>({ op: "list", bucket: "models" });
  return access<LibraryItem[]>("readwrite", (store, finish) => {
    function list() {
      const req = store.getAll(IDBKeyRange.bound("info:", "info;"));
      req.onsuccess = () =>
        finish(req.result.map(({ id, name }) => ({ id, name })));
    }
    const old = store.get("info");
    old.onsuccess = () => {
      if (!old.result) return list();
      const files = store.get("model");
      files.onsuccess = () => {
        if (!files.result) return store.transaction.abort();
        const { id } = old.result;
        const display = readDisplay();
        const preferences =
          display?.id === id ? display.preferences : old.result.preferences;
        store.put({ id, name: files.result.name, preferences }, infoKey(id));
        store.put(files.result, fileKey(id));
        store.delete("info");
        store.delete("model");
        list();
      };
    };
  });
}

export async function recall(items: LibraryItem[], selected?: string) {
  const display = readDisplay();
  const id =
    selected ??
    items.find((item) => item.id === display?.id)?.id ??
    items[0]?.id;
  if (!id) return null;
  const stored = disk ? await readItem<Saved>("models", id) : undefined;
  if (disk && !stored) throw Error("Model unavailable");
  const record = stored
    ? { info: stored, model: stored.model }
    : await access<{ info: Info; model: LocalModel }>(
        "readonly",
        (store, finish) => {
          const info = store.get(infoKey(id));
          const files = store.get(fileKey(id));
          files.onsuccess = () =>
            finish({ info: info.result, model: files.result });
        },
      );
  if (!record.info || !record.model) throw new Error("Model unavailable");
  let prefs = record.info.preferences;
  try {
    prefs =
      display?.id === id
        ? display.preferences
        : (JSON.parse(localStorage.getItem(key + ":" + id) ?? "null") ?? prefs);
  } catch {
    /* Fall back to the saved defaults. */
  }
  return { id, model: record.model, preferences: restorePreferences(prefs) };
}

export function remember(
  model: LocalModel,
  preferences: Preferences,
  name: string,
) {
  const id = crypto.randomUUID();
  if (disk)
    return writeItems("models", [[id, { id, model, preferences, name }]]).then(
      () => ({ model, preferences, id }),
    );
  return access<Saved>("readwrite", (store, finish) => {
    store.add(model, fileKey(id));
    store.add({ preferences, id, name }, infoKey(id));
    finish({ model, preferences, id });
  });
}

export function renameModel(id: string, name: string) {
  if (disk)
    return rpc<void>({
      op: "patch",
      bucket: "models",
      ids: [id],
      patch: { name },
    });
  return access<void>("readwrite", (store) => {
    const req = store.get(infoKey(id));
    req.onsuccess = () => {
      if (!req.result) return store.transaction.abort();
      store.put({ ...req.result, name }, infoKey(id));
    };
  });
}

export async function forgetModel(id: string) {
  if (disk)
    await rpc({ op: "patch", bucket: "models", ids: [id], patch: null });
  else
    await access<void>("readwrite", (store) => {
      store.delete(infoKey(id));
      store.delete(fileKey(id));
    });
  try {
    localStorage.removeItem(key + ":" + id);
    if (readDisplay()?.id === id) localStorage.removeItem(key);
  } catch {
    /* Deleted models are never restored from preferences alone. */
  }
}
