"use client";

import { Fragment, useId, useState } from "react";
import { Popover } from "./overlay";

/**
 * Type to narrow a list, arrows to move, Enter to choose. Focus never leaves the text box.
 * Leave the box without choosing and it shows the chosen item again.
 */
export function Combobox<T>({
  id,
  options,
  value,
  onChange,
  getLabel,
  getKey,
  groupBy,
  renderOption,
  filter,
  inputValue,
  onInputChange,
  placeholder,
  invalid,
  autoFocus,
  noOptions = "Nothing found",
  ariaLabel,
}: {
  id?: string;
  options: T[];
  value: T | null;
  onChange: (v: T | null) => void;
  getLabel: (o: T) => string;
  getKey: (o: T) => string | number;
  groupBy?: (o: T) => string;
  renderOption?: (o: T) => React.ReactNode;
  /** Narrows the options for what is typed. Without it, labels are matched. */
  filter?: (options: T[], typed: string) => T[];
  inputValue?: string;
  onInputChange?: (v: string) => void;
  placeholder?: string;
  invalid?: boolean;
  autoFocus?: boolean;
  noOptions?: string;
  ariaLabel?: string;
}) {
  const auto = useId();
  const inputId = id ?? auto;
  const listId = `${inputId}-list`;
  const [input, setInput] = useState<HTMLInputElement | null>(null);
  const [own, setOwn] = useState(value ? getLabel(value) : "");
  const [typing, setTyping] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const chosen = value ? getLabel(value) : "";
  const text = inputValue ?? (typing ? own : chosen);
  const setText = (v: string) => (onInputChange ? onInputChange(v) : setOwn(v));

  const typed = typing ? text.trim() : "";
  const shown = filter ? filter(options, typed) : typed ? options.filter((o) => getLabel(o).toLowerCase().includes(typed.toLowerCase())) : options;
  const at = Math.min(active, shown.length - 1);

  const pick = (o: T) => {
    onChange(o);
    setTyping(false);
    setText(getLabel(o));
    setOpen(false);
  };
  // opens on the chosen item, so Enter keeps it instead of taking the first one
  const show = () => {
    if (open) return;
    const i = value && !typing ? shown.findIndex((o) => getKey(o) === getKey(value)) : -1;
    setActive(i > 0 ? i : 0);
    setOpen(true);
  };
  const leave = () => {
    setOpen(false);
    if (!typing) return;
    setTyping(false);
    if (!text.trim()) {
      onChange(null);
      setText("");
    } else setText(chosen);
  };

  return (
    <>
      <input
        ref={setInput}
        id={inputId}
        className="input"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && shown[at] ? `${listId}-${at}` : undefined}
        aria-invalid={invalid || undefined}
        aria-label={ariaLabel}
        autoComplete="off"
        autoFocus={autoFocus}
        data-autofocus={autoFocus || undefined}
        placeholder={placeholder}
        value={text}
        onFocus={show}
        onClick={show}
        onBlur={leave}
        onChange={(e) => {
          setTyping(true);
          setText(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (!open) return show();
            const n = shown.length;
            if (n) setActive((at + (e.key === "ArrowDown" ? 1 : n - 1)) % n);
          } else if (e.key === "Enter" && open && shown[at]) {
            e.preventDefault();
            pick(shown[at]);
          }
        }}
      />
      <Popover anchor={input} open={open} onClose={() => setOpen(false)} matchWidth keepFocus>
        <div id={listId} role="listbox" className="combo-list" aria-label={ariaLabel}>
          {shown.map((o, i) => {
            const g = groupBy?.(o);
            const newGroup = g && g !== (i ? groupBy!(shown[i - 1]) : undefined);
            return (
              <Fragment key={`${g ?? ""}${getKey(o)}`}>
                {newGroup && <div className="combo-group">{g}</div>}
                <button
                  type="button"
                  id={`${listId}-${i}`}
                  role="option"
                  tabIndex={-1}
                  aria-selected={value !== null && getKey(o) === getKey(value)}
                  data-active={i === at}
                  className="combo-opt"
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseMove={() => setActive(i)}
                  onClick={() => pick(o)}
                >
                  {renderOption ? renderOption(o) : getLabel(o)}
                </button>
              </Fragment>
            );
          })}
          {!shown.length && <div className="combo-empty">{noOptions}</div>}
        </div>
      </Popover>
    </>
  );
}
