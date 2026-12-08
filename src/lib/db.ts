import { Prisma, PrismaClient } from "@prisma/client";

// Database access. The app never queries a client's data without saying
// which client it is working for: every query runs in a transaction that
// first sets app.tenant_id, and the database's row-level security
// (prisma/migrations/*_rls) then only lets that client's rows through.
//
//   tenantDb(id)          - a client's data, query by query
//   tenantTx(id, fn)      - several steps in one transaction for a client
//   platformDb / platformTx - the provider's control panel and sign-in
//                           (every client; never reachable from a client's pages)

const globalForPrisma = globalThis as unknown as { prismaBase?: PrismaClient };
const base =
  globalForPrisma.prismaBase ??
  new PrismaClient({ log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"] });
if (process.env.NODE_ENV !== "production") globalForPrisma.prismaBase = base;

// Tables whose rows belong to a client (they carry tenantId).
const TENANT_MODELS = new Set([
  "TenantModule", "Branch", "Role", "User", "UserBranch", "CustomFieldDef", "AuditLog",
  // Inventory
  "Supplier", "Item", "StockLevel", "SerialUnit", "StockMove", "DocCounter", "PurchaseOrder", "PurchaseOrderLine",
  "GoodsReceipt", "GoodsReceiptLine", "Transfer", "TransferLine", "StockCount", "StockCountLine",
  // POS
  "Till", "TillSession", "Customer", "Sale", "SaleLine", "Payment", "ApprovalPin",
]);

const setTenant = (tenantId: string) => base.$executeRaw`SELECT set_config('app.tenant_id', ${tenantId}, TRUE)`;
const setBypass = () => base.$executeRaw`SELECT set_config('app.bypass_rls', 'on', TRUE)`;

// New rows get the client's id without every caller having to pass it.
function withTenantData(model: string, operation: string, args: Record<string, unknown>, tenantId: string) {
  if (!TENANT_MODELS.has(model)) return args;
  const stamp = (d: unknown) => (d && typeof d === "object" ? { ...(d as object), tenantId } : d);
  if (operation === "create") return { ...args, data: stamp(args.data) };
  if (operation === "createMany" || operation === "createManyAndReturn")
    return { ...args, data: Array.isArray(args.data) ? args.data.map(stamp) : stamp(args.data) };
  if (operation === "upsert") return { ...args, create: stamp(args.create) };
  return args;
}

export function tenantDb(tenantId: string) {
  if (!tenantId) throw new Error("tenantDb: no client given");
  return base.$extends({
    name: "tenant",
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          const scoped = withTenantData(model, operation, (args ?? {}) as Record<string, unknown>, tenantId);
          const [, result] = await base.$transaction([setTenant(tenantId), query(scoped as typeof args)]);
          return result;
        },
      },
    },
  });
}
export type TenantDb = ReturnType<typeof tenantDb>;

export async function tenantTx<T>(tenantId: string, fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  if (!tenantId) throw new Error("tenantTx: no client given");
  return base.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenantId}, TRUE)`;
    return fn(tx);
  });
}

export const platformDb = base.$extends({
  name: "platform",
  query: {
    $allModels: {
      async $allOperations({ args, query }) {
        const [, result] = await base.$transaction([setBypass(), query(args)]);
        return result;
      },
    },
  },
});

export async function platformTx<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  return base.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.bypass_rls', 'on', TRUE)`;
    return fn(tx);
  });
}

// Only for tests: the raw client, with no client context (sees nothing).
export const unscopedDbForTests = base;
