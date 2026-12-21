// All amounts are whole paisa. 1 rupee = 100 paisa.

/** Rs 2,53,775 (paisa shown only when there are any) */
export function rs(paisa: number): string {
  const neg = paisa < 0;
  const p = Math.abs(paisa);
  const rupees = Math.floor(p / 100).toLocaleString("en-IN");
  const rest = p % 100;
  return `${neg ? "−" : ""}Rs ${rupees}${rest ? "." + String(rest).padStart(2, "0") : ""}`;
}

/** The same without "Rs", for table columns that already say so */
export const amt = (paisa: number): string => rs(paisa).replace("Rs ", "");

/** Short form for charts and tiles: 12.3 lakh, 1.2 crore */
export function lakh(paisa: number): string {
  const r = Math.abs(paisa) / 100;
  const s = paisa < 0 ? "−" : "";
  if (r >= 1e7) return `${s}${trim(r / 1e7)} crore`;
  if (r >= 1e5) return `${s}${trim(r / 1e5)} lakh`;
  if (r >= 1e3) return `${s}${trim(r / 1e3)}k`;
  return `${s}${Math.round(r)}`;
}
const trim = (n: number) => (n >= 100 ? String(Math.round(n)) : n.toFixed(1).replace(/\.0$/, ""));

/** "1 crore 25 lakh 40 thousand" – read back while typing, so a missing zero is obvious */
export function inWords(paisa: number): string {
  let r = Math.floor(Math.abs(paisa) / 100);
  const parts: string[] = [];
  for (const [size, word] of [[1e7, "crore"], [1e5, "lakh"], [1e3, "thousand"]] as const) {
    const n = Math.floor(r / size);
    if (n) parts.push(`${n.toLocaleString("en-IN")} ${word}`);
    r %= size;
  }
  if (r) parts.push(String(r));
  return parts.join(" ");
}

/** Reads "1,20,000", "1200*3", "4500+250.50" or "२५०००" as paisa. Null when it is not a number. */
export function parseMoney(input: string): number | null {
  const s = input.replace(/[०-९]/g, (d) => String("०१२३४५६७८९".indexOf(d))).replace(/[,\s]|rs\.?/gi, "");
  if (!s) return null;
  if (!/^\d*\.?\d+([+\-*/]\d*\.?\d+)*$/.test(s.replace(/\.$/, ""))) return null;
  const tokens = s.replace(/\.$/, "").match(/\d*\.?\d+|[+\-*/]/g)!;
  const terms = [Number(tokens[0])];
  for (let i = 1; i < tokens.length; i += 2) {
    const n = Number(tokens[i + 1]);
    if (tokens[i] === "*") terms[terms.length - 1] *= n;
    else if (tokens[i] === "/") terms[terms.length - 1] /= n;
    else terms.push(tokens[i] === "-" ? -n : n);
  }
  const total = Math.round(terms.reduce((a, b) => a + b, 0) * 100);
  return Number.isSafeInteger(total) ? total : null;
}

/** Tax on an amount, rounded to the paisa */
export const taxOn = (net: number, rateBp: number): number => Math.round((net * rateBp) / 10000);

/** Splits `total` in proportion to `weights` so the parts add up exactly. The remainder goes to the largest weight. */
export function split(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!sum) return weights.map(() => 0);
  const parts = weights.map((w) => Math.floor((total * w) / sum));
  parts[weights.indexOf(Math.max(...weights))] += total - parts.reduce((a, b) => a + b, 0);
  return parts;
}
