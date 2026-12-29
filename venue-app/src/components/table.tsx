"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/ui/button";
import { Row } from "./kit";

export interface Col<T> {
  label: string;
  /** The heading is read out, not shown: a column of buttons needs no words above it */
  quiet?: boolean;
  cell: (r: T) => React.ReactNode;
  right?: boolean;
  /** A share such as "30%" is given up first when the room runs out; its words then end in … */
  width?: number | string;
  /** Left out where the table itself has less room than this many px */
  from?: 840 | 910 | 1020;
  /** What the heading of a group shows in this column, such as its total */
  sum?: (rows: T[]) => React.ReactNode;
}

/** Rows that belong together, under a heading of their own. They come in the order their first row has in the list. */
export interface Groups<T> {
  of: (r: T) => string;
  head: (key: string, rows: T[]) => React.ReactNode;
}

/**
 * A table where there is room for one, a list on a phone. Whole rows are pressable; the first cell is the real link.
 * `foot` is one or more <tr> elements, for totals.
 */
export function DataTable<T>({ rows, cols, id, href, open, phone, foot, card = true, dim, groups }: { rows: T[]; cols: Col<T>[]; id: (r: T) => string | number; href?: (r: T) => string | null; open?: (r: T) => void; phone: (r: T) => React.ReactNode; foot?: React.ReactNode; card?: boolean; dim?: boolean; groups?: Groups<T> }) {
  const router = useRouter();
  const cls = (c: Col<T>) => [c.right && "is-right", c.from && `from-${c.from}`].filter(Boolean).join(" ") || undefined;
  const parts = groups ? [...new Set(rows.map(groups.of))].map((key) => ({ key, rows: rows.filter((r) => groups.of(r) === key) })) : [{ key: "all", rows }];

  const line = (r: T) => {
    const to = href?.(r) ?? null;
    const press = (e: React.MouseEvent) => {
      // the row's own links and buttons do their own work, and marking text to copy it is not a press
      if ((e.target as HTMLElement).closest("a, button") || window.getSelection()?.toString()) return;
      if (!to) open?.(r);
      else if (e.metaKey || e.ctrlKey) window.open(to, "_blank");
      else router.push(to);
    };
    const first = (words: React.ReactNode) => (to ? <Link href={to} className="cell-link">{words}</Link> : open ? <button type="button" className="cell-btn" onClick={() => open(r)}>{words}</button> : words);
    return (
      <tr key={id(r)} className={to || open ? "is-live" : undefined} onClick={to || open ? press : undefined}>
        {cols.map((c, i) => <td key={c.label} className={cls(c)}>{i === 0 ? first(c.cell(r)) : c.cell(r)}</td>)}
      </tr>
    );
  };

  const body = (
    <div className={`table-box${dim ? " table-dim" : ""}`}>
      <div className="as-table">
        <table className="table">
          <thead>
            <tr>{cols.map((c) => <th key={c.label} scope="col" className={cls(c)} style={{ width: c.width }}>{c.quiet ? <span className="sr-only">{c.label}</span> : c.label}</th>)}</tr>
          </thead>
          {parts.map((p) => (
            <tbody key={p.key}>
              {groups && (
                <tr className="group-row">
                  {cols.map((c, i) => (i === 0 ? <th key={c.label} scope="rowgroup"><div className="group-name">{groups.head(p.key, p.rows)}</div></th> : <td key={c.label} className={cls(c)}>{c.sum?.(p.rows)}</td>))}
                </tr>
              )}
              {p.rows.map(line)}
            </tbody>
          ))}
          {foot && <tfoot>{foot}</tfoot>}
        </table>
      </div>
      {parts.map((p) => (
        <div key={p.key} className="as-list phone-list">
          {groups && <h2 className="group-line"><span className="group-name">{groups.head(p.key, p.rows)}</span>{cols.find((c) => c.sum)?.sum?.(p.rows)}</h2>}
          {p.rows.map((r) => (
            <Row key={id(r)} href={href?.(r) ?? undefined} onClick={open && !href?.(r) ? () => open(r) : undefined}>
              {phone(r)}
            </Row>
          ))}
        </div>
      ))}
    </div>
  );
  return card ? <div className="card card-clip">{body}</div> : body;
}

export function More({ show, loading, onClick }: { show: boolean; loading: boolean; onClick: () => void }) {
  if (!show) return null;
  return (
    <div className="center mt-16">
      <Button onClick={onClick} disabled={loading}>
        {loading ? "Loading…" : "Show more"}
      </Button>
    </div>
  );
}
