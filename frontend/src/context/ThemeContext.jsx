import { createContext, useContext, useEffect, useMemo, useState, useCallback } from "react";
import {
  normalizeColorMode,
  resolveColorTheme,
  getNextColorMode,
  readStoredColorMode,
  saveColorMode,
} from "../utils/colorMode";

const ThemeContext = createContext({
  mode: "system",
  resolvedTheme: "light",
  isDark: false,
  setMode: () => {},
  cycleMode: () => {},
});

function getSystemPrefersDark() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function ThemeProvider({ children }) {
  const [mode, setModeState] = useState(() => readStoredColorMode());
  const [systemPrefersDark, setSystemPrefersDark] = useState(() => getSystemPrefersDark());

  // Listen live to OS/browser system theme changes
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mql = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e) => setSystemPrefersDark(Boolean(e.matches));
    mql.addEventListener?.("change", onChange);
    return () => mql.removeEventListener?.("change", onChange);
  }, []);

  const resolvedTheme = resolveColorTheme(mode, systemPrefersDark);
  const isDark = resolvedTheme === "dark";

  // Sync `.dark` class & `data-theme` on <html>
  useEffect(() => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    root.classList.toggle("dark", isDark);
    root.setAttribute("data-theme", resolvedTheme);
    root.style.colorScheme = resolvedTheme;
  }, [isDark, resolvedTheme]);

  const setMode = useCallback((nextMode) => {
    const normalized = normalizeColorMode(nextMode);
    setModeState(normalized);
    saveColorMode(normalized);
  }, []);

  const cycleMode = useCallback(() => {
    setModeState((prev) => {
      const next = getNextColorMode(prev);
      saveColorMode(next);
      return next;
    });
  }, []);

  const value = useMemo(
    () => ({
      mode,
      resolvedTheme,
      isDark,
      setMode,
      cycleMode,
    }),
    [mode, resolvedTheme, isDark, setMode, cycleMode]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useColorMode() {
  return useContext(ThemeContext);
}
