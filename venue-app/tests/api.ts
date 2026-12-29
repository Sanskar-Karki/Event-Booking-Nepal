import { expect } from "vitest";
import * as route from "@/app/api/v1/[...path]/route";
import { hashPassword } from "@/server/core/auth";
import type { Role } from "@/shared/permissions";
import { owner, type Venue } from "./helpers";

// Requests to the real API route, as a browser or another system sends them.

export const HOST = "books.test";
export interface Opts { cookie?: string; bearer?: string; key?: string; site?: string | null; origin?: string; venue?: number; from?: string }
export async function call(method: "GET" | "POST" | "PUT" | "DELETE", path: string, body?: unknown, o: Opts = {}) {
  const headers: Record<string, string> = { host: HOST };
  if (body !== undefined) headers["content-type"] = "application/json";
  if (o.cookie) headers.cookie = `mandap_session=${o.cookie}`;
  if (o.bearer) headers.authorization = `Bearer ${o.bearer}`;
  if (o.key) headers["idempotency-key"] = o.key;
  if (o.site !== null) headers["sec-fetch-site"] = o.site ?? "same-origin";
  if (o.origin) headers.origin = o.origin;
  if (o.venue) headers["x-venue"] = String(o.venue);
  if (o.from) headers["x-forwarded-for"] = o.from;
  const url = new URL(`https://${HOST}/api/v1/${path}`);
  const res = await route[method](new Request(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), { params: Promise.resolve({ path: url.pathname.split("/").slice(3) }) });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null, cookie: res.headers.get("set-cookie") };
}
export const tokenOf = (r: { cookie: string | null }) => r.cookie!.match(/mandap_session=([^;]+)/)![1];

export const newPhone = (start = "97") => `${start}${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
/** Somebody with a login and the password "correct horse" */
export async function newPerson(name: string, phone = newPhone()) {
  const id = (await owner.query(`insert into users (name, phone, password_hash) values ($1, $2, $3) returning id`, [name, phone, await hashPassword("correct horse")])).rows[0].id as number;
  return { id, phone };
}
export async function signIn(phone: string, password = "correct horse") {
  const r = await call("POST", "session/sign-in", { login: phone, password });
  expect(r.status).toBe(200);
  expect(r.cookie).toMatch(/HttpOnly/);
  expect(r.cookie).toMatch(/SameSite=Lax/);
  expect(r.cookie).toMatch(/Secure/);
  return tokenOf(r);
}
export async function login(v: Venue, role: Role = "Owner") {
  if (role === "Owner") return signIn(v.phone);
  const p = await newPerson(role);
  await owner.query(`insert into memberships values ($1, $2, $3)`, [v.id, p.id, role]);
  return signIn(p.phone);
}
