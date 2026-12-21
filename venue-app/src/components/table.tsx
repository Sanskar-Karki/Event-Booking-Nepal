"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/ui/button";
import { Row } from "./kit";

export interface Col<T> {
  label: string;
  cell: (r: T) => React.ReactNode;
  right?: boolean;
  width?: number | string;
  /** Hidden on narrower screens, where the row gets its own short form */
  wide?: boolean;
}

/**
 * A table on a computer, a list on a phone. Whole rows are pressable; the first cell is the real link.
 * `foot` is one or more <tr> elements, for totals.
 */
export function DataTable<T>({ rows, cols, id, href, open, phone, foot, card = true, dim }: { rows: T[]; cols: Col<T>[]; id: (r: T) => string | number; href?: (r: T) => string | null; open?: (r: T) => void; phone: (r: T) => React.ReactNode; foot?: React.ReactNode; card?: boolean; dim?: boolean }) {
  const router = useRouter();
  const cls = (c: Col<T>) => [c.right && "is-right", c.wide && "is-wide"].filter(Boolean).join(" ") || undefined;
  const body = (
    <div className={dim ? "table-dim" : undefined}>
      <div className="hide-tablet" style={{ overflowX: "auto" }}>
        <table className="table">
          <thead>
            <tr>
              {cols.map((c) => (
                <th key={c.label} className={cls(c)} style={{ width: c.width }}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const to = href?.(r) ?? null;
              const live = !!to || !!open;
              return (
                <tr
                  key={id(r)}
                  className={live ? "is-live" : undefined}
                  onClick={
                    live
                      ? (e) => {
                          if ((e.target as HTMLElement).closest("a, button") || window.getSelection()?.toString()) return;
                          if (to) {
                            if (e.metaKey || e.ctrlKey) window.open(to, "_blank");
                            else router.push(to);
                          } else open?.(r);
                        }
                      : undefined
                  }
                >
                  {cols.map((c, i) => (
                    <td key={c.label} className={cls(c)}>
                      {i === 0 && to ? (
                        <Link href={to} className="cell-link">
                          {c.cell(r)}
                        </Link>
                      ) : i === 0 && open ? (
                        <button type="button" className="cell-btn" onClick={() => open(r)}>
                          {c.cell(r)}
                        </button>
                      ) : (
                        c.cell(r)
                      )}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
          {foot && <tfoot>{foot}</tfoot>}
        </table>
      </div>
      <div className="only-tablet phone-list">
        {rows.map((r) => (
          <Row key={id(r)} href={href?.(r) ?? undefined} onClick={open && !href?.(r) ? () => open(r) : undefined}>
            {phone(r)}
          </Row>
        ))}
      </div>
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
