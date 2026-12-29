"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Open and closed for something that drops down from its button. It closes on a click or a move of the focus
 * outside, and on Escape, which hands the focus back to the button (marked with data-trigger).
 */
export function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = () => {
    setOpen(false);
    ref.current?.querySelector<HTMLElement>("[data-trigger]")?.focus({ preventScroll: true });
  };

  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      close();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", onKey, true);
    // near the bottom of a small screen, bring all of it up
    ref.current?.querySelector(".pop")?.scrollIntoView({ block: "nearest" });
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  return { open, setOpen, close, ref };
}
