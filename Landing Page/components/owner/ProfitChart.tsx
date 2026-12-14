"use client";

import { useState } from "react";
import { months } from "@/lib/owner-demo";
import { npr } from "@/lib/venues";

const W = 720, H = 300, PAD = { t: 28, r: 12, b: 32, l: 56 };
const MAX = 1000000;
const TICKS = [0, 250000, 500000, 750000, 1000000];
const lakh = (n: number) => (n === 0 ? "0" : `${n / 100000}L`);

// Rounded top corners only, so bars sit flat on the baseline.
function bar(x: number, y: number, w: number, h: number, r = 4) {
  const rr = Math.min(r, h, w / 2);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

export default function ProfitChart() {
  const [view, setView] = useState<"chart" | "table">("chart");
  const [hover, setHover] = useState<number | null>(null);
  const iw = W - PAD.l - PAD.r, ih = H - PAD.t - PAD.b;
  const step = iw / months.length, bw = Math.min(56, step * 0.5);
  const y = (v: number) => PAD.t + ih - (v / MAX) * ih;
  const best = months.reduce((b, m, i) => (!m.partial && m.profit > months[b].profit ? i : b), 0);

  return (
    <div className="app-window chart-window">
      <div className="app-bar">
        <span>Profit by month</span>
        <div className="seg-mini" role="tablist" aria-label="View">
          <button role="tab" aria-selected={view === "chart"} onClick={() => setView("chart")}>Chart</button>
          <button role="tab" aria-selected={view === "table"} onClick={() => setView("table")}>Table</button>
        </div>
      </div>
      <div className="app-body">
        <div className="chart-head">
          <div><span className="muted">November net profit</span><strong className="mono">{npr(months[best].profit)}</strong></div>
          <span className="chart-delta">+{npr(months[best].profit - months[best - 1].profit)} vs October</span>
        </div>

        {view === "chart" ? (
          <div className="chart" onMouseLeave={() => setHover(null)}>
            <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Net profit per month, July to December 2026. November is highest.">
              <defs>
                <pattern id="partial" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                  <rect width="6" height="6" className="hatch-bg" />
                  <line x1="0" y1="0" x2="0" y2="6" className="hatch-line" strokeWidth="2" />
                </pattern>
              </defs>
              {TICKS.map((t) => (
                <g key={t}>
                  <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} className={t === 0 ? "axis-base" : "grid"} />
                  <text x={PAD.l - 10} y={y(t)} className="axis-label" textAnchor="end" dominantBaseline="middle">{lakh(t)}</text>
                </g>
              ))}
              {months.map((m, i) => {
                const cx = PAD.l + step * i + step / 2;
                const top = y(m.profit);
                return (
                  <g key={m.m} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0} className="bar-g" aria-label={`${m.m}: profit ${npr(m.profit)}`}>
                    <rect x={cx - step / 2} y={PAD.t} width={step} height={ih} className={`hit${hover === i ? " on" : ""}`} />
                    <path d={bar(cx - bw / 2, top, bw, PAD.t + ih - top)} className={m.partial ? "bar bar-partial" : i === best ? "bar bar-best" : "bar"} fill={m.partial ? "url(#partial)" : undefined} />
                    <text x={cx} y={H - 10} textAnchor="middle" className="axis-label">{m.m}{m.partial ? " (to date)" : ""}</text>
                    {i === best && <text x={cx} y={top - 10} textAnchor="middle" className="bar-label">{npr(m.profit)}</text>}
                  </g>
                );
              })}
            </svg>
            {hover !== null && (
              <div className="tip" style={{ left: `${((PAD.l + step * hover + step / 2) / W) * 100}%`, top: `${(y(months[hover].profit) / H) * 100}%` }}>
                <strong>{months[hover].m} 2026{months[hover].partial ? ", to 8 Dec" : ""}</strong>
                <span><i>Income</i><b className="mono">{npr(months[hover].income)}</b></span>
                <span><i>Expenses</i><b className="mono">−{npr(months[hover].expenses)}</b></span>
                <span className="tip-total"><i>Profit</i><b className="mono">{npr(months[hover].profit)}</b></span>
              </div>
            )}
          </div>
        ) : (
          <table className="pnl chart-table">
            <thead><tr><th>Month</th><th className="num">Income</th><th className="num">Expenses</th><th className="num">Profit</th></tr></thead>
            <tbody>
              {months.map((m) => (
                <tr key={m.m}><td>{m.m}{m.partial ? " (to date)" : ""}</td><td className="mono num">{npr(m.income)}</td><td className="mono num">−{npr(m.expenses)}</td><td className="mono num">{npr(m.profit)}</td></tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="chart-note muted">Hatched bar: December so far. Hover a month for income and expenses.</p>
      </div>
    </div>
  );
}
