"use client";

import Link from "next/link";
import { rs } from "@/lib/format";
import type { MonthResult } from "@/lib/types";
import { lakh } from "@/shared/money";
import { useMedia, usePhone } from "@/ui/overlay";
import css from "./months-chart.module.css";

/** Round steps from 0 to just above the highest amount: 1, 2 or 5 with zeros, never more than five of them */
export function steps(highest: number): number[] {
  const rough = Math.max(highest, 100) / 4;
  const unit = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((n) => n * unit).find((s) => s >= rough)!;
  return Array.from({ length: Math.ceil(highest / step) + 1 }, (_, i) => i * step);
}

/**
 * Income beside expenses, one pair of columns a month, with the profit written under each. It needs at least two months
 * to compare. Every month opens its own report; pointing at one, or reaching it with the keyboard, shows its exact amounts.
 */
export function MonthsChart({ months, today }: { months: MonthResult[]; today: string }) {
  const phone = usePhone();
  const narrow = useMedia("(max-width: 379px)");
  const shown = phone ? months.slice(narrow ? -5 : -6) : months;
  const scale = steps(Math.max(...shown.flatMap((m) => [m.income, m.expense])));
  const top = scale.at(-1)!;
  const tall = (v: number) => ({ height: `${(Math.max(0, v) / top) * 100}%` });
  const year = months.at(-1)!.fiscal_year;
  const net = months.filter((m) => m.fiscal_year === year).reduce((a, m) => a + m.income - m.expense, 0);
  const word = (v: number) => (v < 0 ? "loss" : "profit");
  return (
    <section className="card">
      <div className={css.head}>
        <div className="figure">
          <h2 className="figure-label">{net < 0 ? "Loss" : "Profit"} so far in {year}</h2>
          <p className="figure-value num">{rs(Math.abs(net))}</p>
        </div>
        <p className={css.key}><span><i className={css.earned} /> Income</span><span><i className={css.spent} /> Expenses</span></p>
      </div>
      <div className={css.chart}>
        <div className={css.scale} aria-hidden>
          {scale.map((v) => <span key={v} style={{ bottom: `${(v / top) * 100}%` }}><b className="num">{v ? lakh(v) : 0}</b></span>)}
        </div>
        <span className={css.lead} aria-hidden>Profit</span>
        <ul className={css.months} aria-label="Income and expenses by month" style={{ "--n": shown.length } as React.CSSProperties}>
          {shown.map((m, i) => {
            const profit = m.income - m.expense;
            const name = `${m.label}${m.end_date >= today ? " so far" : ""}`;
            const [figure, unit] = lakh(profit).split(" ");
            return (
              <li key={m.key}>
                <Link href={`/reports/profit-loss?from=${m.start_date}&to=${m.end_date}`} className={css.month}>
                  <span className={css.bars} aria-hidden>
                    <span className={css.earned} style={tall(m.income)} />
                    <span className={css.spent} style={tall(m.expense)} />
                  </span>
                  <span className={css.name}>{m.label.split(" ")[0]}</span>
                  <span className="sr-only">{`${name.slice(name.indexOf(" "))}: income ${rs(m.income)}, expenses ${rs(m.expense)}, profit `}</span>
                  <span className={`num ${css.profit}`}>{m.income || m.expense ? <>{figure}{unit && <span className={css.unit}> {unit}</span>}</> : "–"}</span>
                  <span className={css.tip} aria-hidden data-side={i < shown.length / 2 ? "right" : "left"}>
                    <span className="strong">{name}</span>
                    <span className={css.tipLine}><i className={css.earned} /><span className="num strong">{rs(m.income)}</span> income</span>
                    <span className={css.tipLine}><i className={css.spent} /><span className="num strong">{rs(m.expense)}</span> expenses</span>
                    <span className={css.tipLine}><i /><span className="num strong">{rs(Math.abs(profit))}</span> {word(profit)}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
