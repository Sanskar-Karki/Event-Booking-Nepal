import "@/server/routes";
import { changePassword, person, signIn, signOut, switchVenue, COOKIE } from "@/server/core/auth";
import { AppError } from "@/server/core/errors";
import { address, assertSameSite, body, cookie, dispatch, failure, json, parse } from "@/server/core/http";
import { join, openVenue, signUp } from "@/server/core/signup";
import { whoami } from "@/server/core/whoami";
import { serve } from "@/server/service-routes";
import * as S from "@/shared/schemas";

type Context = { params: Promise<{ path: string[] }> };

const setCookie = (req: Request, value: string, maxAge: number) => {
  const https = (req.headers.get("x-forwarded-proto") ?? new URL(req.url).protocol).startsWith("https");
  return { "set-cookie": `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${https ? "; Secure" : ""}` };
};

/** Signing in and out, and coming to a venue, happen before a venue is known, so they sit outside the normal routes */
async function session(req: Request, action: string): Promise<Response | null> {
  if (action === "me" && req.method === "GET") {
    const me = await whoami(cookie(req));
    return me ? json(me) : json({ error: { code: "SIGNED_OUT", message: "Please sign in." } }, 401);
  }
  if (req.method !== "POST") return null;
  assertSameSite(req);
  if (action === "sign-in") {
    const v = parse(S.signIn, await body(req));
    const s = await signIn(v.login, v.password, req.headers.get("user-agent") ?? "");
    return json({ ok: true }, 200, setCookie(req, s.token, s.maxAge));
  }
  if (action === "sign-up") {
    const s = await signUp(parse(S.signUp, await body(req)), address(req), req.headers.get("user-agent") ?? "");
    return json({ ok: true }, 200, setCookie(req, s.token, s.maxAge));
  }
  if (action === "sign-out") {
    const token = cookie(req);
    if (token) await signOut(token);
    return json({ ok: true }, 200, setCookie(req, "", 0));
  }
  if (action === "change-password") {
    const v = parse(S.changePassword, await body(req));
    await changePassword(cookie(req) ?? "", v.current, v.next);
    return json({ ok: true });
  }
  if (action === "switch-venue") {
    const v = (await body(req)) as { tenantId?: number };
    await switchVenue(cookie(req) ?? "", Number(v.tenantId) || 0);
    return json({ ok: true });
  }
  if (action === "open-venue" || action === "join") {
    const token = cookie(req) ?? "";
    const me = await person(token);
    if (!me) throw new AppError("SIGNED_OUT", "Please sign in again.", 401);
    if (action === "join") await join(token, parse(S.join, await body(req)).code);
    else await openVenue(token, me, parse(S.openVenue, await body(req)));
    return json({ ok: true });
  }
  return null;
}

async function handle(req: Request, ctx: Context): Promise<Response> {
  const { path } = await ctx.params;
  try {
    if (path[0] === "service") return await serve(req, path.slice(1));
    const r = path[0] === "session" && path.length === 2 ? await session(req, path[1]) : null;
    if (r) return r;
  } catch (e) {
    return failure(e);
  }
  return dispatch(req, path);
}

export { handle as GET, handle as POST, handle as PUT, handle as DELETE };
