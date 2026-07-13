import { create } from "zustand";

export type Theme = "midnight" | "dim" | "charcoal" | "light";

const STORAGE_KEY = "spotidrome.theme";
const THEMES: Theme[] = ["midnight", "dim", "charcoal", "light"];

function loadTheme(): Theme {
  const stored = localStorage.getItem(STORAGE_KEY);
  return (THEMES as string[]).includes(stored ?? "") ? (stored as Theme) : "midnight";
}

function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
}

interface ThemeState {
  theme: Theme;
  setTheme: (theme: Theme) => void;
}

const initial = loadTheme();
applyTheme(initial);

export const useThemeStore = create<ThemeState>((set) => ({
  theme: initial,
  setTheme: (theme) => {
    localStorage.setItem(STORAGE_KEY, theme);
    applyTheme(theme);
    set({ theme });
  },
}));
