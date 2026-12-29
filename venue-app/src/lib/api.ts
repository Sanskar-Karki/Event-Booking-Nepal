"use client";

import { useRef, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";

/** The server answers in full sentences; one of them on a line of its own needs no full stop */
const oneLine = (s: string) => (/[.!?]\s/.test(s) ? s : s.replace(/\.$/, ""));

export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
    public detail: Record<string, unknown> & { fields?: Record<string, string> },
  ) {
    super(oneLine(message));
    if (detail.fields) detail.fields = Object.fromEntries(Object.entries(detail.fields).map(([k, v]) => [k, oneLine(v)]));
  }
}

// crypto.randomUUID needs https; a phone on the office wifi opening http://192.168… does not have it
export const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

// The venue this page was opened for. It goes with every request, so a page left open in another tab cannot save
// into a venue that was opened since. The server compares, and `onOther` is told.
let venue: number | null = null;
let onOther: () => void = () => {};
export function atVenue(id: number, changed: () => void) {
  venue = id;
  onOther = changed;
}

export async function api<T>(path: string, init: { method?: string; body?: unknown; key?: string; signal?: AbortSignal } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, {
      method: init.method ?? "GET",
      signal: init.signal,
      headers: { ...(init.body !== undefined ? { "content-type": "application/json" } : {}), ...(init.key ? { "idempotency-key": init.key } : {}), ...(venue ? { "x-venue": String(venue) } : {}) },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new Error("No connection. Check the internet and try again; nothing will be saved twice.");
  }
  const data = await res.json().catch(() => null);
  if (res.ok) return data as T;
  if (res.status === 401 && !path.startsWith("/session/")) window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
  const { code = "SERVER", message = "Something went wrong. Please try again.", ...detail } = data?.error ?? {};
  if (code === "NO_VENUE") window.location.assign("/start");
  if (code === "VENUE_CHANGED") onOther();
  throw new ApiError(code, message, res.status, detail);
}

/** Reads keep showing the last answer while the next one loads, so tables never blink */
export function useGet<T>(path: string | null, opts: { keep?: boolean; staleTime?: number } = {}) {
  return useQuery<T, Error>({
    queryKey: [path],
    queryFn: ({ signal }) => api<T>(path!, { signal }),
    enabled: !!path,
    placeholderData: opts.keep === false ? undefined : keepPreviousData,
    ...(opts.staleTime !== undefined ? { staleTime: opts.staleTime } : {}),
  });
}

/**
 * Sends one change. The same key goes with every attempt until it succeeds, so pressing Save again after a
 * dropped connection can never record the money twice.
 */
export function useSave() {
  const qc = useQueryClient();
  const key = useRef<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ message: string; fields: Record<string, string>; code: string } | null>(null);
  async function save<T>(method: "POST" | "PUT" | "DELETE", path: string, body: unknown = {}): Promise<T | null> {
    if (saving) return null;
    setSaving(true);
    setError(null);
    key.current ??= newKey();
    try {
      const out = await api<T>(path, { method, body, key: key.current });
      key.current = null;
      await qc.invalidateQueries();
      return out;
    } catch (e) {
      const a = e instanceof ApiError ? e : null;
      if (a && a.status < 500) key.current = null; // the server refused it, so nothing was saved under this key
      setError({ message: (e as Error).message, fields: a?.detail.fields ?? {}, code: a?.code ?? "OFFLINE" });
      return null;
    } finally {
      setSaving(false);
    }
  }
  return { save, saving, error, clearError: () => setError(null) };
}

/** Uploads one file to a transaction */
export async function attach(entryId: number, file: File): Promise<void> {
  if (file.size > 5 * 1024 * 1024) throw new Error("Files can be up to 5 MB");
  const base64 = await new Promise<string>((ok, bad) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(",")[1]);
    r.onerror = () => bad(new Error("The file could not be read"));
    r.readAsDataURL(file);
  });
  await api(`/entries/${entryId}/files`, { method: "POST", body: { fileName: file.name, mime: file.type, base64 } });
}

export function qs(params: Record<string, string | number | undefined | null | false>): string {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== false && v !== "") s.set(k, String(v));
  const out = s.toString();
  return out ? `?${out}` : "";
}
