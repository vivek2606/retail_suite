import { branchFilter, requirePermission } from "@/lib/session";
import { ActionForm } from "@/components/action-form";
import { LinesEditor } from "@/components/lines-editor";
import { Card, Field, inputCls, PageHeader } from "@/components/ui";
import { createTransfer } from "../../actions";
import { pickItems } from "../../pick-items";

export default async function NewTransferPage() {
  const ctx = await requirePermission("inventory.transfer");
  const [mine, all, items] = await Promise.all([
    ctx.db.branch.findMany({ where: { isActive: true, ...branchFilter(ctx) }, orderBy: { code: "asc" } }),
    ctx.db.branch.findMany({ where: { isActive: true }, orderBy: { code: "asc" } }),
    pickItems(ctx.db, false),
  ]);
  return (
    <div>
      <PageHeader title="New transfer" description="Scan each unit's serial number as it goes into the van." />
      <div className="p-6">
        <Card className="p-5">
          <ActionForm action={createTransfer} submit="Send">
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="From">
                <select name="fromBranchId" className={inputCls}>
                  {mine.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="To">
                <select name="toBranchId" defaultValue={all.find((b) => b.id !== mine[0]?.id)?.id} className={inputCls}>
                  {all.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Notes (driver, vehicle…)">
                <input name="notes" className={inputCls} />
              </Field>
            </div>
            <LinesEditor items={items} withCost={false} withSerials />
          </ActionForm>
        </Card>
      </div>
    </div>
  );
}
