import { useState } from "react";

/** Light or dark, and the switch for it. The first value is set before the page is drawn, in src/app/layout.tsx. */
export function useTheme(): [string, () => void] {
  const [mode, setMode] = useState(() => (typeof document === "undefined" ? "light" : (document.documentElement.dataset.theme ?? "light")));
  return [
    mode,
    () => {
      const next = mode === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = next;
      try {
        localStorage.setItem("sewa-theme", next);
      } catch {
        // private window: lasts until the tab closes
      }
      setMode(next);
    },
  ];
}
