import { useSyncExternalStore } from "react";
const defaults = {
  sentence: true,
  words: true,
  grammar: true,
  hideParticles: false,
  unlearned: false,
};
const storageKey = "uta:reading-layout";
function loadLayout() {
  const layout = { ...defaults };
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) || "null");
    for (const key of Object.keys(layout) as (keyof typeof defaults)[])
      if (typeof stored?.[key] === "boolean") layout[key] = stored[key];
  } catch {
    /* Use defaults when browser storage is unavailable. */
  }
  return layout;
}

export type ReadingKey = keyof typeof defaults;
let current = loadLayout();
let persisted = true;
const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
function update(next: typeof defaults) {
  current = next;
  try {
    localStorage.setItem(storageKey, JSON.stringify(next));
    persisted = true;
  } catch {
    persisted = false;
  }
  listeners.forEach((fn) => fn());
}
export function useReadingLayout() {
  const layout = useSyncExternalStore(
    subscribe,
    () => current,
    () => defaults,
  );
  return {
    layout,
    persisted,
    toggle: (key: ReadingKey) => update({ ...current, [key]: !current[key] }),
    reset: () => update({ ...defaults }),
  };
}
