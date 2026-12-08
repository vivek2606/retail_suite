import { z } from "zod";
import { tenantTx } from "@/lib/db";
import { tillApi, tillFor, tillUser } from "@/lib/pos/api";
import { tillEvent } from "@/lib/pos/events";
import { applyEvent, TillError } from "@/lib/pos/server";

const body = z.object({ tillId: z.string(), deviceId: z.string(), events: z.array(z.unknown()).max(100) });

// A till sends what it did while offline, oldest first. Each event is its
// own transaction and is recorded once, however often it is sent.
export async function POST(req: Request) {
  return tillApi(async (ctx) => {
    const b = body.parse(await req.json());
    const till = await tillFor(ctx, b.tillId);
    const results: { id: string; ok: boolean; error?: string; retry?: boolean }[] = [];
    for (const raw of b.events) {
      const p = tillEvent.safeParse(raw);
      const id = String((raw as { id?: unknown })?.id ?? "?");
      if (!p.success) {
        results.push({ id, ok: false, error: "The till sent a sale the server can't read." });
        continue;
      }
      if (p.data.tillId !== till.id) {
        results.push({ id, ok: false, error: "Sale is for another till." });
        continue;
      }
      try {
        await tenantTx(ctx.tenant.id, (tx) => applyEvent(tx, tillUser(ctx), p.data));
        results.push({ id, ok: true });
      } catch (e) {
        if (!(e instanceof TillError)) throw e;
        // 409: something it depends on hasn't arrived - keep it and stop here to keep the order.
        results.push({ id, ok: false, error: e.message, retry: e.status === 409 });
        if (e.status === 409) break;
      }
    }
    return { results, bound: till.deviceId === b.deviceId };
  });
}
