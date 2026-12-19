import { useSyncExternalStore } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

/** "system" follows the phone; "light" / "dark" override it. Saved on the phone. */
export type ThemePreference = "system" | "light" | "dark";

const KEY = "makersflow_theme";
let current: ThemePreference = "system";
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

AsyncStorage.getItem(KEY)
  .then((v) => {
    if (v === "light" || v === "dark" || v === "system") {
      current = v;
      notify();
    }
  })
  .catch(() => {});

export function setThemePreference(next: ThemePreference) {
  current = next;
  notify();
  AsyncStorage.setItem(KEY, next).catch(() => {});
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function useThemePreference() {
  const pref = useSyncExternalStore(subscribe, () => current, () => current);
  return [pref, setThemePreference] as const;
}
