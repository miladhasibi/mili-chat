import { create } from "zustand";

type Theme = "light" | "dark" | "system";
const root = document.documentElement;
const darkBar = document.querySelector<HTMLMetaElement>('meta[name="theme-color"][media]');
const barMedia = { light: "not all", dark: "all", system: "(prefers-color-scheme: dark)" };

function preference(value?: string | null): Theme {
  return value === "light" || value === "dark" ? value : "system";
}

export const useTheme = create<Theme>(() => preference(root.dataset.theme));

function apply(theme: Theme) {
  root.dataset.theme = theme;
  if (darkBar) darkBar.media = barMedia[theme];
}

apply(useTheme.getState());
useTheme.subscribe(apply);
window.addEventListener("storage", (event) => {
  if (event.key === "mili-theme" || event.key === null)
    useTheme.setState(preference(event.newValue));
});

export function chooseTheme(theme: Theme) {
  useTheme.setState(theme);
  try {
    if (theme === "system") localStorage.removeItem("mili-theme");
    else localStorage.setItem("mili-theme", theme);
  } catch (_error) {
    // Keep the selection for this page when storage is disabled.
  }
}
