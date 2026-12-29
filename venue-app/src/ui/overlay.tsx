"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";

// Dialogs, the side panel, popovers and menus, on the browser's own <dialog> and popover layer:
// focus stays inside a dialog, Escape closes, and a popover opened inside a panel is drawn above it.

// what each query said on the screen. A sheet of paper is narrower than the window, and printing must not rebuild the page for it
const onScreen = new Map<string, boolean>();
function matches(query: string): boolean {
  if (!window.matchMedia("print").matches) onScreen.set(query, window.matchMedia(query).matches);
  return onScreen.get(query) ?? window.matchMedia(query).matches;
}

/** True while the media query matches. Server render assumes a computer. */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => matches(query),
    () => false,
  );
}
export const usePhone = () => useMedia("(max-width: 599px)");
export const useDesktop = () => !useMedia("(max-width: 899px)");

/** Browsers before Safari 17, Chrome 114 and Firefox 125 have no popover layer: there a popover is a plain fixed box. */
export const canPop = () => typeof HTMLElement !== "undefined" && "showPopover" in HTMLElement.prototype;
const popOpen = (el: HTMLElement) => canPop() && el.matches(":popover-open");

/**
 * React gives autoFocus before a dialog or popover is shown, when nothing hidden can take focus.
 * So a field that wants focus also carries data-autofocus, and the overlay focuses it once it is shown.
 */
const focusWanted = (root: HTMLElement) => root.querySelector<HTMLElement>("[data-autofocus]")?.focus({ preventScroll: true });

// Safari treats the focus around a window differently from the others, in two ways.
// A clicked button gets no focus, so the window has nobody to hand it back to: the last thing pressed gets it just before.
// And the keyboard's ring appears around the button a window gives the focus to, also after a tap: then it is taken off.
let pressed: HTMLElement | null = null;
let byHand = false;
if (typeof document !== "undefined") {
  document.addEventListener("click", (e) => (pressed = e.target instanceof Element ? e.target.closest<HTMLElement>("button, a[href]") : null), true);
  document.addEventListener("pointerdown", () => (byHand = true), true);
  document.addEventListener("keydown", () => (byHand = false), true);
}
const focusQuietly = (el: HTMLElement) => el.focus({ preventScroll: true, focusVisible: false } as FocusOptions);
function noRing() {
  const at = document.activeElement;
  if (!byHand || !(at instanceof HTMLElement) || !at.matches("button:focus-visible, a:focus-visible")) return;
  at.blur();
  focusQuietly(at);
}
function show(d: HTMLDialogElement) {
  if (pressed?.isConnected && document.activeElement?.contains(pressed)) focusQuietly(pressed);
  d.showModal();
  focusWanted(d);
  noRing();
}
function shut(d: HTMLDialogElement) {
  d.close();
  noRing();
}

function useModal(open: boolean) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) show(d);
    if (!open && d.open) shut(d);
  }, [open]);
  // Taken off the page while it is open: close it first, so that focus goes back to the button it came from
  useLayoutEffect(() => {
    const d = ref.current;
    return () => {
      if (d?.open) shut(d);
    };
  }, []);
  return ref;
}

/** Open dialogs, newest last. Escape goes to the newest. */
const openModals: object[] = [];

/**
 * Escape, caught on the key itself. A browser lets a page refuse only the first "cancel" after a press,
 * so a dialog that answers "not yet" would be shut by the second one without React knowing.
 */
function useEscape(open: boolean, run: () => void) {
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });
  useEffect(() => {
    if (!open) return;
    const me = {};
    openModals.push(me);
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || openModals.at(-1) !== me) return;
      e.preventDefault();
      latest.current();
    };
    window.addEventListener("keydown", key);
    return () => {
      openModals.splice(openModals.indexOf(me), 1);
      window.removeEventListener("keydown", key);
    };
  }, [open]);
}

/** Only the dialog's own event: closing a file picker inside it without choosing sends a "cancel" that bubbles up here */
const own = (e: React.SyntheticEvent) => e.target === e.currentTarget;

/** A centred dialog. Escape and a press outside both call onClose, unless it is busy. */
export function Dialog({ open, onClose, children, className = "", labelledBy, label, busy }: { open: boolean; onClose: () => void; children: React.ReactNode; className?: string; labelledBy?: string; label?: string; busy?: boolean }) {
  const ref = useModal(open);
  useEscape(open, () => {
    if (!busy) onClose();
  });
  return (
    <dialog
      ref={ref}
      className={`dialog ${className}`}
      aria-labelledby={labelledBy}
      aria-label={label}
      // the back gesture on a phone
      onCancel={(e) => {
        if (!own(e)) return;
        e.preventDefault();
        if (!busy) onClose();
      }}
      // shut by the browser itself: keep the state in step
      onClose={(e) => {
        if (own(e) && open) onClose();
      }}
      onMouseDown={(e) => {
        if (own(e) && !busy) onClose();
      }}
    >
      {open && children}
    </dialog>
  );
}

/**
 * The panel for recording and looking things up: from the right on a computer, from the bottom on a phone.
 * Escape, the back gesture and a press outside all call `onLeave`, which may ask first. `onShut` runs when it is gone,
 * also when the browser shut it by itself.
 */
export function Sheet({ open, onLeave, onShut, children, labelledBy }: { open: boolean; onLeave: () => void; onShut: () => void; children: React.ReactNode; labelledBy?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEscape(open, onLeave);
  useLayoutEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open) {
      d.classList.remove("is-closing");
      if (!d.open) show(d);
      return;
    }
    if (!d.open) return;
    // plays the slide-out, then really closes
    d.classList.add("is-closing");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const h = setTimeout(() => {
      shut(d);
      d.classList.remove("is-closing");
      onShut();
    }, reduced ? 0 : 160);
    return () => clearTimeout(h);
  }, [open, onShut]);
  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby={labelledBy}
      onCancel={(e) => {
        if (!own(e)) return;
        e.preventDefault();
        onLeave();
      }}
      onClose={(e) => {
        if (own(e) && open) onShut();
      }}
      onMouseDown={(e) => {
        if (own(e)) onLeave();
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
    if (matchWidth) el.style.width = `${Math.max(r.width, 300)}px`;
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
    // scrolled out of sight: without its anchor it would float over something else
    let seen = false;
    const io = new IntersectionObserver((all) => {
      if (all.at(-1)!.isIntersecting) seen = true;
      else if (seen) close.current();
    });
    io.observe(anchor);
    window.addEventListener("pointerdown", outside, true);
    window.addEventListener("keydown", key, true);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      openPops.splice(openPops.indexOf(el), 1);
      ro.disconnect();
      io.disconnect();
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
