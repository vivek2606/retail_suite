import { requirePermission } from "@/lib/session";
import { activeFields, showCustomValue } from "@/lib/custom-fields";
import { ActionForm } from "@/components/action-form";
import { CustomFieldInputs } from "@/components/custom-field-inputs";
import { Badge, Card, Field, inputCls, PageHeader } from "@/components/ui";
import { saveSupplier } from "../actions";
import type { Supplier, CustomFieldDef } from "@prisma/client";

function SupplierFields({ s, defs }: { s?: Supplier; defs: CustomFieldDef[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-4">
      <Field label="Name">
        <input name="name" defaultValue={s?.name} required className={inputCls} />
      </Field>
      <Field label="Phone">
        <input name="phone" defaultValue={s?.phone ?? ""} className={inputCls} />
      </Field>
      <Field label="Email">
        <input name="email" type="email" defaultValue={s?.email ?? ""} className={inputCls} />
      </Field>
      <Field label="Address">
        <input name="address" defaultValue={s?.address ?? ""} className={inputCls} />
      </Field>
      <CustomFieldInputs defs={defs} values={s?.custom} />
      {s && (
        <Field label="Status">
          <select name="isActive" defaultValue={s.isActive ? "on" : "off"} className={inputCls}>
            <option value="on">Active</option>
            <option value="off">No longer used</option>
          </select>
        </Field>
      )}
    </div>
  );
}

export default async function SuppliersPage() {
  const ctx = await requirePermission("inventory.receive");
  const [suppliers, defs] = await Promise.all([
    ctx.db.supplier.findMany({ orderBy: [{ isActive: "desc" }, { name: "asc" }], include: { _count: { select: { receipts: true } } } }),
    activeFields(ctx.db, "SUPPLIER"),
  ]);
  return (
    <div>
      <PageHeader title="Suppliers" description="Who you buy from. Used on purchase orders and goods received." />
      <div className="space-y-6 p-6">
        <Card className="p-5">
          <h2 className="mb-3 text-sm font-semibold">Add a supplier</h2>
          <ActionForm action={saveSupplier.bind(null, null)} submit="Add supplier">
            <SupplierFields defs={defs} />
          </ActionForm>
        </Card>
        <Card className="divide-y divide-slate-100">
          {suppliers.length === 0 && <p className="p-5 text-sm text-slate-500">No suppliers yet.</p>}
          {suppliers.map((s) => (
            <details key={s.id} className="group p-4">
              <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2">
                <span>
                  <span className="font-medium">{s.name}</span>
                  <span className="ml-2 text-sm text-slate-500">{[s.phone, s.email, ...defs.map((f) => showCustomValue(f, (s.custom as Record<string, unknown>)[f.key]))].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="flex items-center gap-2 text-sm text-slate-500">
                  {s._count.receipts} deliveries {!s.isActive && <Badge tone="rose">Not used</Badge>}
                  <span className="text-indigo-600 group-open:hidden">Edit</span>
                </span>
              </summary>
              <div className="mt-4">
                <ActionForm action={saveSupplier.bind(null, s.id)} submit="Save">
                  <SupplierFields s={s} defs={defs} />
                </ActionForm>
              </div>
            </details>
          ))}
        </Card>
      </div>
    </div>
  );
}
