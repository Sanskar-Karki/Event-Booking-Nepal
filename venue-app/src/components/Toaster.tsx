"use client";

import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { canPop } from "@/ui/overlay";
import { Button, IconButton } from "@/ui/button";
import { Check, CircleAlert, X } from "lucide-react";

interface Toast {
  id: number;
  text: string;
  detail?: string;
  bad?: boolean;
  actions?: { label: string; run: () => void }[];
  ms: number;
}
let list: Toast[] = [];
let next = 1;
const subs = new Set<() => void>();
const emit = (l: Toast[]) => {
  list = l;
  subs.forEach((f) => f());
};
const close = (id: number) => emit(list.filter((t) => t.id !== id));

export function toast(text: string, o: Partial<Omit<Toast, "id" | "text">> = {}) {
  const t: Toast = { id: next++, text, ms: o.actions?.length ? 9000 : 5000, ...o };
  emit([...list.slice(-2), t]);
  return t.id;
}

const EMPTY: Toast[] = [];
export function Toaster() {
  const toasts = useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => list, () => EMPTY);
  const ref = useRef<HTMLDivElement>(null);
  // in the top layer, and brought forward on each message, so it also shows above an open panel or dialog
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !canPop()) return;
    if (el.matches(":popover-open")) el.hidePopover();
    if (toasts.length) el.showPopover();
  }, [toasts]);
  return (
    <div className="toasts no-print" role="status" aria-live="polite" popover="manual" ref={ref}>
      {toasts.map((t) => (
        <One key={t.id} t={t} />
      ))}
    </div>
  );
}

function One({ t }: { t: Toast }) {
  useEffect(() => {
    const h = setTimeout(() => close(t.id), t.ms);
    return () => clearTimeout(h);
  }, [t.id, t.ms]);
  return (
    <div className="toast">
      {t.bad ? <CircleAlert size={18} className="toast-bad" /> : <Check size={18} className="toast-ok" />}
      <div className="grow">
        <div className="toast-text">{t.text}</div>
        {t.detail && <div className="toast-detail">{t.detail}</div>}
      </div>
      {t.actions?.map((a) => (
        <Button key={a.label} variant="ghost" size="sm" onClick={() => (close(t.id), a.run())}>
          {a.label}
        </Button>
      ))}
      <IconButton small label="Close message" onClick={() => close(t.id)}>
        <X size={15} />
      </IconButton>
    </div>
  );
}
