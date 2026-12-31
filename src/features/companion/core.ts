import { ModelError } from "./local";

export const integrity = "sha384-MeKqhuhBpq1ZqqshjOzqDOQJ/00BuDVdnNeYgPKul9hmgROzmT17WkmUeFJ9Jlrb";
const path = "/live2d/live2dcubismcore.min.js";
const cacheName = "uta-note-core-v1";

async function verify(file: Blob) {
  const digest = await crypto.subtle.digest("SHA-384", await file.arrayBuffer());
  if ("sha384-" + btoa(String.fromCharCode(...new Uint8Array(digest))) !== integrity)
    throw new ModelError("Core 校验失败，请使用匹配的官方 05 版本。");
}

export async function installCore(file: File) {
  await verify(file);
  const cache = await caches.open(cacheName);
  await cache.put(path, new Response(file));
}

export async function coreSource() {
  const cached = await (await caches.open(cacheName)).match(path);
  if (!cached) return path;
  const blob = await cached.blob();
  await verify(blob);
  return URL.createObjectURL(blob.slice(0, blob.size, "text/javascript"));
}
