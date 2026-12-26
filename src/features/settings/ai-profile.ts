import { useSyncExternalStore } from "react";
type Profile = { key: string; model: string };
const profiles = new Map<string, Profile>();
const listeners = new Set<() => void>();
const empty = { key: "", model: "" };
const deepseek = { key: "", model: "deepseek-flash" };
const slot = "uta:deepseek:profile";
try {
  const data = JSON.parse(localStorage.getItem(slot) ?? "null");
  if (
    typeof data?.key === "string" &&
    ["deepseek-flash", "deepseek-v4-pro"].includes(data.model)
  )
    profiles.set("DeepSeek", { key: data.key, model: data.model });
} catch {}
export let remembered = true;
export function saveProfile(next: Profile, remember: boolean) {
  if (remember && next.key) localStorage.setItem(slot, JSON.stringify(next));
  else localStorage.removeItem(slot);
  remembered = !next.key || remember;
  profiles.set("DeepSeek", next);
  listeners.forEach((f) => f());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function getProfile(provider: string) {
  return profiles.get(provider) ?? (provider === "DeepSeek" ? deepseek : empty);
}
export function useProfile(provider: string) {
  const current = useSyncExternalStore(subscribe, () => getProfile(provider));
  function set(next: Profile) {
    profiles.set(provider, next);
    listeners.forEach((f) => f());
  }
  return [current, set] as const;
}
