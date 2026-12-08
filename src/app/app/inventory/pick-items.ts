import type { TenantDb } from "@/lib/db";
import type { PickItem } from "@/components/lines-editor";

// Items offered in the lines editor.
export async function pickItems(db: TenantDb, withCost: boolean): Promise<PickItem[]> {
  const items = await db.item.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, sku: true, barcode: true, name: true, isSerialised: true, avgCost: true } });
  return items.map((i) => ({ id: i.id, sku: i.sku, barcode: i.barcode, name: i.name, isSerialised: i.isSerialised, cost: withCost ? Number(i.avgCost) : 0 }));
}
