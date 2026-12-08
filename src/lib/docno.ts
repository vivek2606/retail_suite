import type { Prisma } from "@prisma/client";

// The client's next running number for a kind of document, e.g. "PO-00012".
// Safe when two people save at once (one row, locked by the update).
export const DOC_PREFIX = { purchaseOrder: "PO", goodsReceipt: "GRN", transfer: "TR", stockCount: "CNT" } as const;

export async function nextDocNo(tx: Prisma.TransactionClient, tenantId: string, key: keyof typeof DOC_PREFIX): Promise<string> {
  const rows = await tx.$queryRaw<{ last: number }[]>`
    INSERT INTO "DocCounter" ("tenantId", "key", "last") VALUES (${tenantId}, ${key}, 1)
    ON CONFLICT ("tenantId", "key") DO UPDATE SET "last" = "DocCounter"."last" + 1
    RETURNING "last"`;
  return `${DOC_PREFIX[key]}-${String(rows[0].last).padStart(5, "0")}`;
}
