import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { getTenantUser, type TenantContext } from "@/lib/session";
import { TillError } from "./server";

// Wraps the till's API routes: a signed-in user of a client with POS,
// errors as JSON the till can show.
export async function tillApi(handler: (ctx: TenantContext) => Promise<unknown>) {
  try {
    const ctx = await getTenantUser();
    if (!ctx) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
    if (!ctx.has("pos")) return NextResponse.json({ error: "Your business doesn't have POS billing." }, { status: 403 });
    return NextResponse.json(await handler(ctx), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof TillError) return NextResponse.json({ error: e.message }, { status: e.status });
    if (e instanceof ZodError) return NextResponse.json({ error: "The till sent something unexpected.", detail: e.issues.slice(0, 3) }, { status: 400 });
    console.error("till api", e);
    return NextResponse.json({ error: "Something went wrong on the server." }, { status: 500 });
  }
}

// The till, if this user may sell at it.
export async function tillFor(ctx: TenantContext, tillId: string, permission = "pos.sell") {
  if (!ctx.can(permission)) throw new TillError("You're not allowed to do this.", 403);
  const till = await ctx.db.till.findUnique({ where: { id: tillId }, include: { branch: true } });
  if (!till || !till.isActive) throw new TillError("This till is not set up or is switched off.", 404);
  if (!ctx.inBranch(till.branchId)) throw new TillError("You don't work at this till's branch.", 403);
  return till;
}

export const tillUser = (ctx: TenantContext) => ({ tenantId: ctx.tenant.id, userId: ctx.user.id, userName: ctx.user.name });
