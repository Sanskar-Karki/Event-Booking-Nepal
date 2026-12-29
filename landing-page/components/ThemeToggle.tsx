"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";

type Theme = "light" | "dark";
const KEY = "sewa-theme";

function systemTheme(): Theme {
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

const now = () => document.documentElement.dataset.theme as Theme | undefined;
const watch = (changed: () => void) => {
  const seen = new MutationObserver(changed);
  seen.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return () => seen.disconnect();
};

/** words: as a line of the menu, with what it does written out */
export default function ThemeToggle({ words = false }: { words?: boolean }) {
  const theme = useSyncExternalStore(watch, now, () => undefined);

  useEffect(() => {
    // Follow the device setting until the person picks a theme themselves.
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => { if (!localStorage.getItem(KEY)) document.documentElement.dataset.theme = systemTheme(); };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const toggle = () => {
    const next: Theme = now() === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem(KEY, next);
  };

  const label = theme === "dark" ? "Switch to light mode" : "Switch to dark mode";
  return (
    <button type="button" className={words ? "menu-theme" : "theme-toggle"} onClick={toggle} {...(!words && { "aria-label": label, title: label })}>
      {words && label}
      {/* Both icons render on the server; CSS shows the right one, so there is no flash before hydration */}
      <Sun size={16} strokeWidth={1.5} aria-hidden className="icon-sun" />
      <Moon size={16} strokeWidth={1.5} aria-hidden className="icon-moon" />
    </button>
  );
}
