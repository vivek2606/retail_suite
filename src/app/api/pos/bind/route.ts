import { z } from "zod";
import { tenantTx } from "@/lib/db";
import { tillApi, tillFor, tillUser } from "@/lib/pos/api";
import { bindTill } from "@/lib/pos/server";

const body = z.object({ tillId: z.string(), deviceId: z.string().min(8).max(64), deviceName: z.string().trim().min(1).max(80), takeOver: z.boolean().default(false) });

// This browser becomes the till's device; returns its first block of receipt numbers.
export async function POST(req: Request) {
  return tillApi(async (ctx) => {
    const b = body.parse(await req.json());
    await tillFor(ctx, b.tillId);
    const block = await tenantTx(ctx.tenant.id, (tx) => bindTill(tx, tillUser(ctx), { ...b, mayTakeOver: ctx.can("pos.closeTill") }));
    return { block };
  });
}
