"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check } from "lucide-react";
import { usePopover } from "./usePopover";
import { TriggerFace } from "./Trigger";

export type Option = { value: string; label: string; hint?: string; disabled?: boolean };

type Props = {
  value: string;
  onChange: (v: string) => void;
  options: readonly Option[];
  placeholder?: string;
  /** Small caption above the value, for the search bar style. */
  caption?: string;
  icon?: React.ReactNode;
  name?: string;
  required?: boolean;
  className?: string;
  "aria-label"?: string;
  align?: "start" | "end";
};

/** A listbox dropdown in the site's own style, with full keyboard support. */
export default function Select({ value, onChange, options, placeholder = "Choose one", caption, icon, name, required, className = "", align = "start", ...rest }: Props) {
  const { open, setOpen, ref } = usePopover();
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  const [active, setActive] = useState(0);
  const current = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const i = options.findIndex((o) => o.value === value && !o.disabled);
    setActive(i >= 0 ? i : options.findIndex((o) => !o.disabled));
    list.current?.focus({ preventScroll: true });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { list.current?.querySelector(".is-active")?.scrollIntoView({ block: "nearest" }); }, [active]);

  const pick = (i: number) => {
    if (options[i]?.disabled) return;
    onChange(options[i].value);
    setOpen(false);
    btn.current?.focus();
  };
  const step = (from: number, dir: 1 | -1) => {
    for (let i = from + dir; i >= 0 && i < options.length; i += dir) if (!options[i].disabled) return i;
    return from;
  };
  const onKey = (e: React.KeyboardEvent) => {
    const k = e.key;
    if (k === "ArrowDown") { e.preventDefault(); setActive((a) => step(a, 1)); }
    else if (k === "ArrowUp") { e.preventDefault(); setActive((a) => step(a, -1)); }
    else if (k === "Home") { e.preventDefault(); setActive(step(-1, 1)); }
    else if (k === "End") { e.preventDefault(); setActive(step(options.length, -1)); }
    else if (k === "Enter" || k === " ") { e.preventDefault(); pick(active); }
    else if (k === "Tab") setOpen(false);
    else if (k.length === 1) {
      const i = options.findIndex((o) => !o.disabled && o.label.toLowerCase().startsWith(k.toLowerCase()));
      if (i >= 0) setActive(i);
    }
  };

  return (
    <div className={`dd ${className}`} ref={ref}>
      <button
        ref={btn}
        type="button"
        className="dd-trigger"
        data-trigger
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        aria-label={rest["aria-label"]}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setOpen(true); } }}
      >
        <TriggerFace icon={icon} caption={caption} value={current?.label} placeholder={placeholder} />
      </button>
      {/* Keeps native form validation for required fields; it sits under the trigger so the browser's message points at it. */}
      {(name || required) && (
        <input className="dd-native" tabIndex={-1} aria-hidden name={name} required={required} value={value} onChange={() => {}} onInvalid={() => btn.current?.focus()} />
      )}
      {open && (
        <ul
          ref={list}
          id={`${id}-list`}
          role="listbox"
          tabIndex={-1}
          aria-activedescendant={`${id}-${active}`}
          className={`pop dd-list${align === "end" ? " pop-end" : ""}`}
          onKeyDown={onKey}
        >
          {options.map((o, i) => (
            <li
              key={o.value}
              id={`${id}-${i}`}
              role="option"
              aria-selected={o.value === value}
              aria-disabled={o.disabled || undefined}
              className={`dd-option${i === active ? " is-active" : ""}`}
              onPointerEnter={() => !o.disabled && setActive(i)}
              onClick={() => pick(i)}
            >
              <span className="dd-option-text">
                <span>{o.label}</span>
                {o.hint && <span className="dd-hint">{o.hint}</span>}
              </span>
              {o.value === value && <Check size={16} strokeWidth={1.5} aria-hidden />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
