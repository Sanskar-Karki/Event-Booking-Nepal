export type Cell = string | number | null | undefined;

/** Numbers are paisa and leave as rupees. Text that a spreadsheet could run as a formula is made harmless. */
const cell = (v: Cell): string => {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return (v / 100).toFixed(2);
  const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function downloadCsv(name: string, head: string[], rows: Cell[][]) {
  const text = "﻿" + [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n"); // the mark makes Excel read Nepali names correctly
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  a.download = `${name}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
