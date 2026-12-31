import { disk, diskTakes, rpc, writeItems } from "./disk";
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
  if (disk) return diskTakes(version);
  const all: Take[] = await transaction("readonly", (store) =>
    version === undefined
      ? store.getAll()
      : store.index("version").getAll(version),
  );
  return all.sort((a, b) => b.created - a.created);
}
export const saveTake = (take: Take) =>
  disk
    ? writeItems("recordings", [[take.id, take]])
    : transaction("readwrite", (store) => store.put(take));
export const removeTake = (id: string) =>
  disk
    ? rpc({ op: "patch", bucket: "recordings", ids: [id], patch: null })
    : transaction("readwrite", (store) => store.delete(id));

// Read and patch inside one transaction. Old takes need no database upgrade.
type Change = Pick<Take, "title" | "note" | "favorite" | "best">;
export async function changeTakes(ids: string[], patch: Change | null) {
  if (!ids.length) return;
  if (patch?.best && ids.length !== 1) throw Error("请选择一份最佳录音");
  if (disk) return rpc<void>({ op: "patch", bucket: "recordings", ids, patch });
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

// Never overwrite local audio or displace a previously selected best take.
export async function restoreTakes(incoming: Take[]) {
  if (!incoming.length) return 0;
  if (disk)
    return writeItems(
      "recordings",
      incoming.map((t) => [t.id, t]),
      true,
    );
  let count = 0;
  await transaction("readwrite", (store) => {
    const req = store.getAll();
    req.onsuccess = () => {
      const group = (t: Take) =>
        JSON.stringify([t.version, t.range.a, t.range.b]);
      const ids = new Set(req.result.map((t) => t.id));
      const best = new Set(req.result.filter((t) => t.best).map(group));
      for (const take of incoming) {
        if (ids.has(take.id)) continue;
        const key = group(take);
        store.add(take.best && best.has(key) ? { ...take, best: false } : take);
        if (take.best) best.add(key);
        ids.add(take.id);
        count++;
      }
    };
    return req;
  });
  return count;
}
