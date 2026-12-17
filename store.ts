import { sample, validate, type Song } from "./model.ts";
let db: IDBDatabase;
export async function load(): Promise<Song[]> {
  const request = indexedDB.open("uta-note", 1);
  request.onupgradeneeded = () => request.result.createObjectStore("library");
  db = await new Promise<IDBDatabase>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return new Promise((resolve, reject) => {
    const r = db.transaction("library").objectStore("library").get("songs");
    r.onsuccess = () => {
      try {
        resolve(r.result ? validate(r.result) : [sample()]);
      } catch (e) {
        reject(e);
      }
    };
    r.onerror = () => reject(r.error);
  });
}
export function persist(songs: Song[], onError: () => void): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction("library", "readwrite");
      tx.onabort = () => {
        onError();
        resolve(false);
      };
      tx.oncomplete = () => resolve(true);
      tx.objectStore("library").put({ version: 1, songs }, "songs");
      tx.commit?.();
    } catch {
      onError();
      resolve(false);
    }
  });
}
export function backup(songs: Song[]) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify({ version: 1, songs }, null, 2)], {
      type: "application/json",
    }),
  );
  a.download = "uta-note-" + new Date().toISOString().slice(0, 10) + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
