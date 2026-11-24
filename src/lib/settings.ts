// View-only preferences stored in localStorage (both desktop and browser).
// Data settings live in the Rust settings table / browser store.

export function getSetting(key: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  try {
    return window.localStorage.getItem(`taskpad.setting.${key}`) ?? fallback;
  } catch {
    return fallback;
  }
}

export function setSetting(key: string, value: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`taskpad.setting.${key}`, value);
  } catch {
    // ignore private-mode failures
  }
}
