import type { Prisma } from "@prisma/client";
import { tenantDb } from "./db";

// Who did what, per client. Best effort - never blocks the change itself.
export async function audit(
  tenantId: string,
  actor: string,
  action: string,
  entity: string,
  entityId?: string | null,
  details?: string | null,
  tx?: Prisma.TransactionClient,
) {
  const data = { tenantId, actor, action, entity, entityId: entityId ?? null, details: details?.slice(0, 2000) ?? null };
  try {
    if (tx) await tx.auditLog.create({ data });
    else await tenantDb(tenantId).auditLog.create({ data });
  } catch (e) {
    console.error("audit", e);
  }
}
