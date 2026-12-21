"use client";

import { useEffect, useRef, useState } from "react";
import { formatBS, formatBSShort } from "@/shared/dates";
import { lakh, rs } from "@/shared/money";
import css from "./charts.module.css";

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const o = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)));
    o.observe(ref.current);
    return () => o.disconnect();
  }, []);
  return [ref, w] as const;
}

/** The axis of a chart with nothing in it yet runs to Rs 10,000 */
const EMPTY = 10_000_00;

/** Round steps for an axis: 1, 2 or 5 times a power of ten */
function ticks(min: number, max: number, n = 3): number[] {
  const span = max - min || 1;
  const raw = span / n;
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw)!;
  const out = [];
  for (let v = Math.floor(min / step) * step; v < max + step; v += step) out.push(v);
  return out.length > 1 ? out : [out[0], out[0] + step];
}

const Tip = ({ x, w, children }: { x: number; w: number; children: React.ReactNode }) => (
  <div className={css.tip} style={{ transform: `translateX(${Math.max(0, Math.min(x - 76, w - 152))}px)` }}>{children}</div>
);

/** One balance over time. The crosshair finds the nearest day; arrow keys work too. */
export function CashChart({ data, height = 148 }: { data: { d: string; balance: number }[]; height?: number }) {
  const [ref, w] = useWidth();
  const [at, setAt] = useState<number | null>(null);
  const max = Math.max(...data.map((p) => p.balance));
  const min = Math.min(...data.map((p) => p.balance));
  const t = !min && !max ? ticks(0, EMPTY) : ticks(min > 0 && min > max * 0.35 ? min * 0.96 : Math.min(0, min), max);
  const [lo, hi] = [t[0], t.at(-1)!];
  const left = 62;
  const base = height - 20;
  const x = (i: number) => left + (i / Math.max(1, data.length - 1)) * (w - left - 8);
  const y = (v: number) => 8 + (1 - (v - lo) / (hi - lo)) * (base - 8);
  const line = data.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.balance).toFixed(1)}`).join("");
  const p = at === null ? null : data[at];
  const last = data.length - 1;
  const marks = data.length > 12 ? [0, Math.round(last / 3), Math.round((last * 2) / 3), last] : [0, last];
  const move = (px: number) => setAt(Math.max(0, Math.min(data.length - 1, Math.round(((px - left) / (w - left - 8)) * (data.length - 1)))));
  return (
    <div ref={ref} className={css.chart} style={{ height }} onPointerMove={(e) => move(e.clientX - e.currentTarget.getBoundingClientRect().left)} onPointerLeave={() => setAt(null)}>
      {w > 0 && data.length > 1 && (
        <svg width={w} height={height} tabIndex={0} role="img" aria-label={`Cash, bank and wallets over ${data.length} days, now ${rs(data.at(-1)!.balance)}`} className={css.svg} style={{ outlineOffset: 2 }} onKeyDown={(e) => e.key.startsWith("Arrow") && (e.preventDefault(), setAt(Math.max(0, Math.min(data.length - 1, (at ?? data.length - 1) + (e.key === "ArrowRight" ? 1 : -1)))))} onBlur={() => setAt(null)}>
          {t.map((v) => (
            <g key={v}>
              <line x1={left} x2={w} y1={y(v)} y2={y(v)} className={css.grid} />
              <text x={left - 8} y={y(v) + 4} textAnchor="end" fontSize={11} className={`num ${css.axis}`}>{lakh(v)}</text>
            </g>
          ))}
          <path d={`${line}L${x(data.length - 1)},${base}L${left},${base}Z`} className={css.area} opacity={0.09} />
          <path d={line} className={css.line} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {marks.map((i, k) => (
            <text key={k} x={x(i)} y={height - 4} textAnchor={k === 0 ? "start" : i === last ? "end" : "middle"} fontSize={11} className={css.axis}>{i === last ? "Today" : formatBSShort(data[i].d)}</text>
          ))}
          {p && <line x1={x(at!)} x2={x(at!)} y1={8} y2={base} className={css.cross} />}
          <circle cx={x(at ?? data.length - 1)} cy={y((p ?? data.at(-1)!).balance)} r={4.5} className={css.point} strokeWidth={2} />
        </svg>
      )}
      {p && (
        <Tip x={x(at!)} w={w}>
          <div className="num text-sm strong">{rs(p.balance)}</div>
          <div className="muted">{formatBS(p.d)}</div>
        </Tip>
      )}
    </div>
  );
}

export interface MonthBar {
  key: string;
  label: string;
  income: number;
  expense: number;
}
/** Earned and spent, month by month. Press a month to open its report. */
export function MonthBars({ data, onPick, height = 176 }: { data: MonthBar[]; onPick?: (m: MonthBar) => void; height?: number }) {
  const [ref, w] = useWidth();
  const [at, setAt] = useState<number | null>(null);
  const t = ticks(0, Math.max(0, ...data.flatMap((m) => [m.income, m.expense])) || EMPTY);
  const hi = t.at(-1)!;
  const left = 46;
  const base = height - 22;
  const band = (w - left) / Math.max(1, data.length);
  const bar = Math.min(24, Math.max(8, band * 0.24));
  const y = (v: number) => 6 + (1 - Math.max(0, v) / hi) * (base - 6);
  const col = (cx: number, v: number, cls: string, on: boolean) => {
    const top = y(v);
    const h = base - top;
    if (h < 0.5) return null;
    const r = Math.min(4, h);
    return <path d={`M${cx},${base}V${top + r}q0,${-r} ${r},${-r}h${bar - 2 * r}q${r},0 ${r},${r}V${base}Z`} className={cls} opacity={on ? 1 : 0.45} style={{ transition: "opacity 120ms" }} />;
  };
  const m = at === null ? null : data[at];
  return (
    <div>
      <div className={`flex gap-16 mb-8 muted ${css.legend}`}>
        {[["Income", "var(--earned)"], ["Expenses", "var(--spent)"]].map(([l, c]) => (
          <div key={l} className="flex items-center gap-6"><span className={css.swatch} style={{ background: c }} />{l}</div>
        ))}
      </div>
      <div ref={ref} className={css.bars} style={{ height }} onPointerLeave={() => setAt(null)}>
        {w > 0 && (
          <svg width={w} height={height} className={css.svg}>
            {t.map((v) => (
              <g key={v}>
                <line x1={left} x2={w} y1={y(v)} y2={y(v)} className={css.grid} />
                <text x={left - 8} y={y(v) + 4} textAnchor="end" fontSize={11} className={`num ${css.axis}`}>{lakh(v)}</text>
              </g>
            ))}
            {data.map((d, i) => {
              const c = left + band * (i + 0.5);
              const on = at === null || at === i;
              return (
                <g key={d.key}>
                  {col(c - bar - 1, d.income, css.earned, on)}
                  {col(c + 1, d.expense, css.spent, on)}
                  <text x={c} y={height - 5} textAnchor="middle" fontSize={11} className={at === i ? css.axisOn : css.axis}>{d.label.split(" ")[0]}</text>
                  <rect x={left + band * i} y={0} width={band} height={height} fill="transparent" tabIndex={0} role={onPick ? "button" : "img"} aria-label={`${d.label}: income ${rs(d.income)}, expenses ${rs(d.expense)}`} style={{ cursor: onPick ? "pointer" : undefined, outlineOffset: -2 }} onPointerEnter={() => setAt(i)} onFocus={() => setAt(i)} onBlur={() => setAt(null)} onClick={() => onPick?.(d)} onKeyDown={(e) => e.key === "Enter" && onPick?.(d)} />
                </g>
              );
            })}
          </svg>
        )}
        {m && (
          <Tip x={left + band * (at! + 0.5)} w={w}>
            <div className={`muted ${css.tipHead}`}>{m.label}</div>
            {([["Income", m.income, "var(--earned)"], ["Expenses", m.expense, "var(--spent)"]] as const).map(([l, v, c]) => (
              <div key={l} className="flex items-center gap-6">
                <span className={css.key} style={{ background: c }} /><span className="num strong">{rs(v)}</span><span className="muted">{l}</span>
              </div>
            ))}
          </Tip>
        )}
      </div>
    </div>
  );
}
