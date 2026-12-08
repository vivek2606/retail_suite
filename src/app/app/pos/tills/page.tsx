import { requirePermission } from "@/lib/session";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, Field, inputCls, PageHeader } from "@/components/ui";
import { releaseTill, saveTill } from "../actions";
import { dateTime } from "@/app/app/inventory/format";
import type { Branch, Till } from "@prisma/client";

function TillFields({ t, branches }: { t?: Till; branches: Branch[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-4">
      <Field label="Code (on receipts)">
        <input name="code" defaultValue={t?.code} required className={`${inputCls} uppercase`} placeholder="IKJ1" />
      </Field>
      <Field label="Name">
        <input name="name" defaultValue={t?.name} required className={inputCls} placeholder="Front counter" />
      </Field>
      <Field label="Branch">
        <select name="branchId" defaultValue={t?.branchId} className={inputCls}>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </Field>
      {t && (
        <Field label="Status">
          <select name="isActive" defaultValue={t.isActive ? "on" : "off"} className={inputCls}>
            <option value="on">In use</option>
            <option value="off">Switched off</option>
          </select>
        </Field>
      )}
    </div>
  );
}

export default async function TillsPage() {
  const ctx = await requirePermission("pos.manageTills");
  const [tills, branches] = await Promise.all([
    ctx.db.till.findMany({ include: { branch: true }, orderBy: [{ branch: { code: "asc" } }, { code: "asc" }] }),
    ctx.db.branch.findMany({ where: { isActive: true, isWarehouse: false }, orderBy: { code: "asc" } }),
  ]);
  return (
    <div>
      <PageHeader title="Tills" description="A till is a counter that takes payments. Any PC, laptop, tablet or phone with a browser can be one." />
      <div className="space-y-6 p-6">
        <Card className="p-5">
          <h2 className="mb-3 text-sm font-semibold">Add a till</h2>
          <ActionForm action={saveTill.bind(null, null)} submit="Add till">
            <TillFields branches={branches} />
          </ActionForm>
        </Card>
        <Card className="divide-y divide-slate-100">
          {tills.length === 0 && <p className="p-5 text-sm text-slate-500">No tills yet.</p>}
          {tills.map((t) => (
            <details key={t.id} className="group p-4">
              <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2">
                <span>
                  <span className="mr-2 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs">{t.code}</span>
                  <span className="font-medium">{t.name}</span> <span className="text-sm text-slate-500">· {t.branch.name}</span>
                </span>
                <span className="flex items-center gap-2 text-sm">
                  {t.deviceName ? <Badge tone="indigo">On {t.deviceName}{t.boundAt && ` since ${dateTime(t.boundAt, ctx.settings.timezone)}`}</Badge> : <Badge>No device yet</Badge>}
                  {!t.isActive && <Badge tone="rose">Off</Badge>}
                  <span className="text-indigo-600 group-open:hidden">Edit</span>
                </span>
              </summary>
              <div className="mt-4 space-y-3">
                <ActionForm action={saveTill.bind(null, t.id)} submit="Save">
                  <TillFields t={t} branches={branches} />
                </ActionForm>
                {t.deviceId && (
                  <form action={releaseTill.bind(null, t.id)} className="text-sm">
                    <button className="text-rose-600 hover:underline">Free this till from {t.deviceName}</button>
                    <span className="ml-2 text-slate-500">(device lost or broken - sales not yet sent from it may be lost)</span>
                  </form>
                )}
              </div>
            </details>
          ))}
        </Card>
      </div>
    </div>
  );
}
