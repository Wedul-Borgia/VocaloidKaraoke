import { sameRange } from "../domain/archive";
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
export async function recordings(version?: string): Promise<Take[]> {
  const all: Take[] = await transaction("readonly", (store) =>
    version === undefined
      ? store.getAll()
      : store.index("version").getAll(version),
  );
  return all.sort((a, b) => b.created - a.created);
}
export const saveTake = (take: Take) =>
  transaction("readwrite", (store) => store.put(take));
export const removeTake = (id: string) =>
  transaction("readwrite", (store) => store.delete(id));

// Read and patch inside one transaction. Old takes need no database upgrade.
type Change = Pick<Take, "title" | "note" | "favorite" | "best">;
export async function changeTakes(ids: string[], patch: Change | null) {
  if (!ids.length) return;
  if (patch?.best && ids.length !== 1) throw Error("请选择一份最佳录音");
  await transaction("readwrite", (store) => {
    const requests = ids.map((id) => {
      if (!patch) return store.delete(id);
      const read = store.get(id);
      read.onsuccess = () => {
        const take: Take | undefined = read.result;
        if (!take) {
          store.transaction.abort();
          return;
        }
        if (patch.best) {
          const group = store.index("version").getAll(take.version);
          group.onsuccess = () => {
            for (const old of group.result as Take[]) {
              if (old.id !== id && old.best && sameRange(take, old))
                store.put({ ...old, best: false });
            }
          };
        }
        store.put({ ...take, ...patch });
      };
      return read;
    });
    return requests[0];
  });
}
