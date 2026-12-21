"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";

// Dialogs, the side panel, popovers and menus, on the browser's own <dialog> and popover layer:
// focus stays inside a dialog, Escape closes, and a popover opened inside a panel is drawn above it.

/** True while the media query matches. Server render assumes a computer. */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
export const usePhone = () => useMedia("(max-width: 599px)");
export const useDesktop = () => !useMedia("(max-width: 899px)");

/**
 * React gives autoFocus before a dialog or popover is shown, when nothing hidden can take focus.
 * So a field that wants focus also carries data-autofocus, and the overlay focuses it once it is shown.
 */
/** Browsers before Safari 17, Chrome 114 and Firefox 125 have no popover layer: there a popover is a plain fixed box. */
export const canPop = () => typeof HTMLElement !== "undefined" && "showPopover" in HTMLElement.prototype;
const popOpen = (el: HTMLElement) => canPop() && el.matches(":popover-open");

const focusWanted = (root: HTMLElement) => root.querySelector<HTMLElement>("[data-autofocus]")?.focus({ preventScroll: true });

function useModal(open: boolean) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      focusWanted(d);
    }
    if (!open && d.open) d.close();
  }, [open]);
  return ref;
}

/** A centred dialog. Escape and a press outside both call onClose, unless it is busy. */
export function Dialog({ open, onClose, children, className = "", labelledBy, label, busy }: { open: boolean; onClose: () => void; children: React.ReactNode; className?: string; labelledBy?: string; label?: string; busy?: boolean }) {
  const ref = useModal(open);
  return (
    <dialog
      ref={ref}
      className={`dialog ${className}`}
      aria-labelledby={labelledBy}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      {open && children}
    </dialog>
  );
}

/**
 * The panel for recording and looking things up: from the right on a computer, from the bottom on a phone.
 * `guard` keeps a half-filled form open when someone presses outside it by mistake; Escape and Close still work.
 */
export function Sheet({ open, onClose, onClosed, guard, children, label }: { open: boolean; onClose: () => void; onClosed?: () => void; guard?: () => boolean; children: React.ReactNode; label?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open) {
      d.classList.remove("is-closing");
      if (!d.open) {
        d.showModal();
        focusWanted(d);
      }
      return;
    }
    if (!d.open) return;
    // plays the slide-out, then really closes
    d.classList.add("is-closing");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const h = setTimeout(() => {
      d.close();
      d.classList.remove("is-closing");
      onClosed?.();
    }, reduced ? 0 : 160);
    return () => clearTimeout(h);
  }, [open, onClosed]);
  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !guard?.()) onClose();
      }}
    >
      {children}
    </dialog>
  );
}

type Place = "bottom-start" | "bottom-end" | "top-start" | "right-end";

/** Open popovers, newest last. Escape closes only the newest, so a calendar inside a picker closes on its own. */
const openPops: HTMLElement[] = [];

/**
 * Floats next to its anchor. Closes on Escape or a press outside, and gives focus back to the anchor.
 * Pass `keepFocus` when the anchor is a text box that keeps typing while the list is open.
 */
export function Popover({ anchor, open, onClose, children, place = "bottom-start", className = "", matchWidth, role, label, id, keepFocus }: { anchor: HTMLElement | null; open: boolean; onClose: () => void; children: React.ReactNode; place?: Place; className?: string; matchWidth?: boolean; role?: string; label?: string; id?: string; keepFocus?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  const position = useCallback(() => {
    const el = ref.current;
    if (!el || !anchor) return;
    const r = anchor.getBoundingClientRect();
    if (matchWidth) el.style.minWidth = `${r.width}px`;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let top: number;
    let left: number;
    if (place === "right-end") {
      left = r.right + 8;
      top = r.bottom - h;
      if (left + w > vw - 8) left = r.left - w - 8;
    } else {
      const below = r.bottom + 4;
      const above = r.top - 4 - h;
      const wantAbove = place === "top-start";
      top = wantAbove ? (above >= 8 ? above : below) : below + h <= vh - 8 || above < 8 ? below : above;
      left = place === "bottom-end" ? r.right - w : r.left;
    }
    el.style.left = `${Math.max(8, Math.min(left, vw - w - 8))}px`;
    el.style.top = `${Math.max(8, Math.min(top, vh - h - 8))}px`;
  }, [anchor, matchWidth, place]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const shown = popOpen(el);
    if (open && anchor) {
      if (!shown && canPop()) el.showPopover();
      position();
      if (!shown) focusWanted(el);
    } else if (shown) el.hidePopover();
    if (open && anchor && !canPop()) focusWanted(el);
  }, [open, anchor, position]);

  useEffect(() => {
    if (!open || !anchor) return;
    const el = ref.current!;
    const outside = (e: PointerEvent) => {
      const t = e.target as Node;
      // a press inside a newer popover (a calendar opened from this one) is not outside
      const inNewer = openPops.slice(openPops.indexOf(el) + 1).some((p) => p.contains(t));
      if (!el.contains(t) && !anchor.contains(t) && !inNewer) close.current();
    };
    openPops.push(el);
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || openPops.at(-1) !== el) return;
      // also keeps a panel behind it from closing
      e.preventDefault();
      e.stopPropagation();
      close.current();
      if (!keepFocus) anchor.focus();
    };
    const ro = new ResizeObserver(position);
    ro.observe(el);
    window.addEventListener("pointerdown", outside, true);
    window.addEventListener("keydown", key, true);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      openPops.splice(openPops.indexOf(el), 1);
      ro.disconnect();
      window.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [open, anchor, position, keepFocus]);

  return (
    <div ref={ref} id={id} popover="manual" hidden={!open || !anchor} role={role} aria-label={label} className={`pop ${className}`}>
      {open && children}
    </div>
  );
}

/** A menu of actions. Arrow keys move, the first item takes focus. */
export function Menu({ anchor, open, onClose, children, place, label, className = "" }: { anchor: HTMLElement | null; open: boolean; onClose: () => void; children: React.ReactNode; place?: Place; label?: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) requestAnimationFrame(() => ref.current?.querySelector<HTMLElement>("[role=menuitem], [role=menuitemradio]")?.focus());
  }, [open]);
  return (
    <Popover anchor={anchor} open={open} onClose={onClose} place={place} className={`menu ${className}`}>
      <div
        ref={ref}
        role="menu"
        aria-label={label}
        onKeyDown={(e) => {
          if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
          e.preventDefault();
          const items = [...e.currentTarget.querySelectorAll<HTMLElement>("[role=menuitem], [role=menuitemradio]")];
          const at = items.indexOf(document.activeElement as HTMLElement);
          items[(at + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus();
        }}
      >
        {children}
      </div>
    </Popover>
  );
}

export function MenuItem({ onClick, children, checked, className = "" }: { onClick: () => void; children: React.ReactNode; checked?: boolean; className?: string }) {
  return (
    <button type="button" role={checked === undefined ? "menuitem" : "menuitemradio"} aria-checked={checked} className={`menu-item ${className}`} onClick={onClick}>
      {children}
    </button>
  );
}
