"use client";

import { useRef } from "react";
import Calendar from "./Calendar";
import { usePopover } from "./usePopover";
import { TriggerFace } from "./Trigger";
import { fmtDate } from "@/lib/availability";

type Props = {
  value: string;
  onChange: (iso: string) => void;
  min?: string;
  isUnavailable?: (iso: string) => boolean;
  placeholder?: string;
  caption?: string;
  icon?: React.ReactNode;
  name?: string;
  required?: boolean;
  className?: string;
  "aria-label"?: string;
};

/** A date field that opens the site's calendar instead of the browser's own picker. */
export default function DatePicker({ value, onChange, min, isUnavailable, placeholder = "Add date", caption, icon, name, required, className = "", ...rest }: Props) {
  const { open, setOpen, ref } = usePopover();
  const btn = useRef<HTMLButtonElement>(null);
  return (
    <div className={`dd ${className}`} ref={ref}>
      <button
        ref={btn}
        type="button"
        className="dd-trigger"
        data-trigger
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={rest["aria-label"] ? `${rest["aria-label"]}${value ? `: ${fmtDate(value)}` : ""}` : undefined}
        onClick={() => setOpen((o) => !o)}
      >
        <TriggerFace icon={icon} caption={caption} value={value ? fmtDate(value) : ""} placeholder={placeholder} />
      </button>
      {(name || required) && (
        <input className="dd-native" tabIndex={-1} aria-hidden name={name} required={required} value={value} onChange={() => {}} onInvalid={() => btn.current?.focus()} />
      )}
      {open && (
        <div className="pop dd-cal" role="dialog" aria-label="Choose a date">
          <Calendar
            value={value || undefined}
            min={min}
            isUnavailable={isUnavailable}
            onChange={(iso) => { onChange(iso); setOpen(false); btn.current?.focus(); }}
          />
        </div>
      )}
    </div>
  );
}
