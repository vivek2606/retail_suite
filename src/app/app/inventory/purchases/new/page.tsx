import Link from "next/link";
import { branchFilter, requirePermission } from "@/lib/session";
import { ActionForm } from "@/components/action-form";
import { LinesEditor } from "@/components/lines-editor";
import { Card, Field, inputCls, PageHeader } from "@/components/ui";
import { createPurchaseOrder } from "../../actions";
import { pickItems } from "../../pick-items";

export default async function NewPurchaseOrderPage() {
  const ctx = await requirePermission("inventory.receive");
  const [suppliers, branches, items] = await Promise.all([
    ctx.db.supplier.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
    ctx.db.branch.findMany({ where: { isActive: true, ...branchFilter(ctx) }, orderBy: { code: "asc" } }),
    pickItems(ctx.db, true),
  ]);
  if (!suppliers.length)
    return (
      <div>
        <PageHeader title="New purchase order" />
        <p className="p-6 text-sm">
          Add a supplier first: <Link href="/app/inventory/suppliers" className="text-indigo-600">Suppliers</Link>.
        </p>
      </div>
    );
  return (
    <div>
      <PageHeader title="New purchase order" />
      <div className="p-6">
        <Card className="p-5">
          <ActionForm action={createPurchaseOrder} submit="Save and mark as ordered">
            <div className="grid gap-3 sm:grid-cols-4">
              <Field label="Supplier">
                <select name="supplierId" className={inputCls}>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Deliver to">
                <select name="branchId" className={inputCls}>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Expected on">
                <input name="expectedOn" type="date" className={inputCls} />
              </Field>
              <Field label="Notes">
                <input name="notes" className={inputCls} />
              </Field>
            </div>
            <LinesEditor items={items} withCost withSerials={false} />
          </ActionForm>
        </Card>
      </div>
    </div>
  );
}
