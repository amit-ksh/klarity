"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

export type WorkspaceTheme = "dark" | "light";

type ThemeState = {
  theme: WorkspaceTheme;
  setTheme: (theme: WorkspaceTheme) => void;
  toggle: () => void;
};

const ThemeContext = createContext<ThemeState>({
  theme: "dark",
  setTheme: () => {},
  toggle: () => {},
});

const STORAGE_KEY = "klarity.theme";

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<WorkspaceTheme>("dark");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "light" || saved === "dark") setThemeState(saved);
    } catch {
      /* storage unavailable */
    }
  }, []);

  const setTheme = useCallback((next: WorkspaceTheme) => {
    setThemeState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* storage unavailable */
    }
  }, []);

  const toggle = useCallback(() => {
    setTheme(theme === "dark" ? "light" : "dark");
  }, [theme, setTheme]);

  const value = useMemo(() => ({ theme, setTheme, toggle }), [theme, setTheme, toggle]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useWorkspaceTheme() {
  return useContext(ThemeContext);
}

/** Themed surface for the workspace main column (sidebar stays light paper). */
export function ThemedContent({ children }: { children: React.ReactNode }) {
  const { theme } = useWorkspaceTheme();
  return (
    <div data-theme={theme} className="min-w-0 flex-1 bg-ink text-fg">
      {children}
    </div>
  );
}
