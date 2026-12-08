import { z } from "zod";
import { tenantTx } from "@/lib/db";
import { tillApi, tillFor, tillUser } from "@/lib/pos/api";
import { closeSession, TillError } from "@/lib/pos/server";

const body = z.object({ sessionId: z.string(), countedCash: z.number().int().min(0), notes: z.string().max(500).optional(), receiptsMade: z.number().int().min(0) });

// Day end. Only once every sale from this session has reached the server.
export async function POST(req: Request) {
  return tillApi(async (ctx) => {
    const b = body.parse(await req.json());
    const s = await ctx.db.tillSession.findUnique({ where: { id: b.sessionId } });
    if (!s) throw new TillError("This till session hasn't reached the server yet. Wait for the sales to send.", 409);
    await tillFor(ctx, s.tillId, "pos.closeTill");
    const arrived = await ctx.db.sale.count({ where: { sessionId: s.id } });
    if (arrived < b.receiptsMade) throw new TillError(`${b.receiptsMade - arrived} sale(s) from this till haven't reached the server yet.`, 409);
    return tenantTx(ctx.tenant.id, (tx) => closeSession(tx, tillUser(ctx), b));
  });
}
