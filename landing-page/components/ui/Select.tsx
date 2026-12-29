"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check } from "lucide-react";
import Trigger from "./Trigger";
import { usePopover } from "./usePopover";

export type Option = {
  value: string;
  label: string;
  /** Stands for "nothing chosen", so the field shows it quietly */
  none?: boolean;
};

/** A list to choose one thing from, in the look of the site and with the keys of a normal one */
export default function Select({ caption, icon, value, onChange, options, className = "" }: {
  caption: string;
  icon?: React.ReactNode;
  value: string;
  onChange: (value: string) => void;
  options: readonly Option[];
  className?: string;
}) {
  const { open, setOpen, close, ref } = usePopover();
  const id = useId();
  const list = useRef<HTMLUListElement>(null);
  const [active, setActive] = useState(0);
  const chosen = options.find((o) => o.value === value);

  useEffect(() => {
    if (open) list.current?.focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const show = () => { setActive(Math.max(0, options.findIndex((o) => o.value === value))); setOpen(true); };
  const pick = (i: number) => { close(); onChange(options[i].value); };
  const onKey = (e: React.KeyboardEvent) => {
    const to = { ArrowDown: active + 1, ArrowUp: active - 1, Home: 0, End: options.length - 1 }[e.key];
    if (to !== undefined) setActive(Math.min(options.length - 1, Math.max(0, to)));
    else if (e.key === "Enter" || e.key === " ") pick(active);
    else if (e.key === "Tab") { close(); return; } // the focus goes on from the button
    else {
      const i = e.key.length === 1 ? options.findIndex((o) => o.label.toLowerCase().startsWith(e.key.toLowerCase())) : -1;
      if (i < 0) return;
      setActive(i);
    }
    e.preventDefault();
  };

  return (
    <div className={`dd ${className}`} ref={ref}>
      <button
        type="button"
        className="trigger"
        data-trigger
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => (open ? close() : show())}
        onKeyDown={(e) => { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); show(); } }}
      >
        <Trigger icon={icon} caption={caption} value={chosen?.none ? "" : chosen?.label} empty={chosen?.label} />
      </button>
      {open && (
        <ul ref={list} id={id} className="pop pop-list" role="listbox" aria-label={caption} tabIndex={-1} aria-activedescendant={`${id}-${active}`} onKeyDown={onKey}>
          {options.map((o, i) => (
            <li key={o.value} id={`${id}-${i}`} role="option" aria-selected={o.value === value} className={i === active ? "is-active" : ""} onPointerMove={() => setActive(i)} onClick={() => pick(i)}>
              {o.label}
              {o.value === value && <Check size={16} strokeWidth={1.5} aria-hidden />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
