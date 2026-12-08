import { z } from "zod";
import { tenantTx } from "@/lib/db";
import { tillApi, tillFor } from "@/lib/pos/api";
import { reserveBlock, TillError } from "@/lib/pos/server";

const body = z.object({ tillId: z.string(), deviceId: z.string() });

// More receipt numbers for the till's device (taken while online, used offline).
export async function POST(req: Request) {
  return tillApi(async (ctx) => {
    const b = body.parse(await req.json());
    const till = await tillFor(ctx, b.tillId);
    if (till.deviceId !== b.deviceId) throw new TillError("This till has moved to another device.", 409);
    return { block: await tenantTx(ctx.tenant.id, (tx) => reserveBlock(tx, till.id)) };
  });
}
