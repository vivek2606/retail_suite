import { tenantTx } from "@/lib/db";
import { tillApi, tillFor } from "@/lib/pos/api";
import { sessionSummary, TillError } from "@/lib/pos/server";

// The running totals of a till session (X report).
export async function GET(req: Request) {
  return tillApi(async (ctx) => {
    const id = new URL(req.url).searchParams.get("id") ?? "";
    const s = await ctx.db.tillSession.findUnique({ where: { id } });
    if (!s) throw new TillError("This till session hasn't reached the server yet.", 404);
    await tillFor(ctx, s.tillId);
    const sum = await tenantTx(ctx.tenant.id, (tx) => sessionSummary(tx, id));
    return { ...sum, session: { id: s.id, status: s.status, openedAt: s.openedAt, openedByName: s.openedByName, closedAt: s.closedAt, closedByName: s.closedByName, countedCash: s.countedCash ? Number(s.countedCash) : null }, saleCount: sum.salesCount + sum.returnsCount };
  });
}
