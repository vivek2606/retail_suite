import Link from "next/link";
import { branchFilter, requirePermission } from "@/lib/session";
import { ActionForm } from "@/components/action-form";
import { LinesEditor } from "@/components/lines-editor";
import { Card, Field, inputCls, PageHeader } from "@/components/ui";
import { receive } from "../../actions";
import { pickItems } from "../../pick-items";

export default async function ReceivePage({ searchParams }: { searchParams: Promise<{ po?: string }> }) {
  const ctx = await requirePermission("inventory.receive");
  const { po: poId } = await searchParams;
  const [suppliers, branches, items, po] = await Promise.all([
    ctx.db.supplier.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
    ctx.db.branch.findMany({ where: { isActive: true, ...branchFilter(ctx) }, orderBy: { code: "asc" } }),
    pickItems(ctx.db, true),
    poId ? ctx.db.purchaseOrder.findUnique({ where: { id: poId }, include: { lines: true, supplier: true, branch: true } }) : null,
  ]);
  if (!suppliers.length)
    return (
      <div>
        <PageHeader title="Receive goods" />
        <p className="p-6 text-sm">
          Add a supplier first: <Link href="/app/inventory/suppliers" className="text-indigo-600">Suppliers</Link>.
        </p>
      </div>
    );
  const initial = po?.lines.filter((l) => l.qtyOrdered > l.qtyReceived).map((l) => ({ itemId: l.itemId, qty: l.qtyOrdered - l.qtyReceived, unitCost: Number(l.unitCost) })) ?? [];
  return (
    <div>
      <PageHeader title={po ? `Receive goods for ${po.number}` : "Receive goods"} description="Check each item as it comes off the van. Scan the serial number / IMEI of every phone, TV or appliance." />
      <div className="p-6">
        <Card className="p-5">
          <ActionForm action={receive} submit="Receive into stock">
            {po && <input type="hidden" name="orderId" value={po.id} />}
            <div className="grid gap-3 sm:grid-cols-4">
              <Field label="Supplier">
                {po ? (
                  <>
                    <input type="hidden" name="supplierId" value={po.supplierId} />
                    <div className="py-2 text-sm font-medium">{po.supplier.name}</div>
                  </>
                ) : (
                  <select name="supplierId" className={inputCls}>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <Field label="Into branch">
                {po ? (
                  <>
                    <input type="hidden" name="branchId" value={po.branchId} />
                    <div className="py-2 text-sm font-medium">{po.branch.name}</div>
                  </>
                ) : (
                  <select name="branchId" className={inputCls}>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <Field label="Supplier's invoice / waybill no.">
                <input name="supplierInvoice" className={inputCls} />
              </Field>
              <Field label="Notes">
                <input name="notes" className={inputCls} />
              </Field>
            </div>
            <LinesEditor items={items} withCost withSerials initial={initial} />
          </ActionForm>
        </Card>
      </div>
    </div>
  );
}
