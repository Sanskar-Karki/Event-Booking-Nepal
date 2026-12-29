import type { z } from "zod";
import * as S from "@/shared/schemas";
import { person } from "./core/auth";
import { AppError } from "./core/errors";
import { assertSameSite, body, cookie, json, parse } from "./core/http";
import * as service from "./core/service";
import { openVenueFor } from "./core/signup";

// The API behind /platform. It is kept apart from the venues' own routes: no role at a venue opens it, and nobody
// on the team gets into a venue's books through it.

type Run = (token: string, input: never, id: number) => Promise<unknown>;
const routes: { method: string; path: string; schema?: z.ZodType; run: Run }[] = [];
const get = (path: string, run: (token: string, id: number) => Promise<unknown>) => routes.push({ method: "GET", path, run: (token, _v, id) => run(token, id) });
const change = <T extends z.ZodType>(method: "POST" | "PUT", path: string, schema: T, run: (token: string, v: z.output<T>, id: number) => Promise<unknown>) => routes.push({ method, path, schema, run: run as Run });

get("venues", (token) => service.venueList(token));
get("venues/:id", (token, id) => service.venue(token, id));
change("POST", "venues", S.openVenueFor, (token, v) => openVenueFor(token, v));
change("PUT", "venues/:id/plan", S.plan, (token, v, id) => service.setPlan(token, id, v));
change("POST", "venues/:id/payments", S.planPayment, (token, v, id) => service.addPayment(token, id, v));
change("POST", "venues/:id/pause", S.pause, (token, v, id) => service.pause(token, id, v));
change("POST", "venues/:id/password", S.ownerPassword, (token, v, id) => service.ownerPassword(token, id, v.userId));
routes.push({ method: "DELETE", path: "payments/:id", run: (token, _v, id) => service.removePayment(token, id) });

export async function serve(req: Request, parts: string[]): Promise<Response> {
  let id = 0;
  const hit = routes.filter((r) => {
    const p = r.path.split("/");
    return p.length === parts.length && p.every((s, i) => (s === ":id" ? /^\d{1,15}$/.test(parts[i]) && ((id = Number(parts[i])), true) : s === parts[i]));
  });
  if (!hit.length) throw new AppError("NOT_FOUND", "No such address.", 404);
  const route = hit.find((r) => r.method === req.method);
  if (!route) throw new AppError("METHOD", "Method not allowed.", 405);
  const token = cookie(req) ?? "";
  const me = await person(token);
  if (!me) throw new AppError("SIGNED_OUT", "Please sign in again.", 401);
  // said here in plain words; the database checks it once more in every function
  if (!me.service) throw new AppError("FORBIDDEN", "This page is only for the team that runs the service.", 403);
  if (req.method !== "GET") assertSameSite(req);
  const input = route.schema ? parse(route.schema, await body(req)) : undefined;
  return json((await route.run(token, input as never, id)) ?? { ok: true });
}
