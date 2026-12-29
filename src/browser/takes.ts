import type { Take } from "../domain/recording";
// Recordings have their own retention and export rules. Library backups never
// traverse this store, and recording cannot change the library revision.
async function transaction<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("uta-note-recordings", 1);
    req.onupgradeneeded = () =>
      req.result
        .createObjectStore("takes", { keyPath: "id" })
        .createIndex("version", "version");
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction("takes", mode);
      const req = run(tx.objectStore("takes"));
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
export async function recordings(version: string): Promise<Take[]> {
  const all: Take[] = await transaction("readonly", (store) =>
    store.index("version").getAll(version),
  );
  return all.sort((a, b) => b.created - a.created);
}
export const saveTake = (take: Take) =>
  transaction("readwrite", (store) => store.put(take));
export const removeTake = (id: string) =>
  transaction("readwrite", (store) => store.delete(id));
