import { requirePermission } from "@/lib/session";
import { Badge, Card, PageHeader } from "@/components/ui";
import { toggleCustomField } from "./actions";
import { ENTITY_LABEL, FieldForm, TYPE_LABEL } from "./field-form";

export default async function CustomFieldsPage() {
  const ctx = await requirePermission("customFields.manage");
  const fields = await ctx.db.customFieldDef.findMany({ orderBy: [{ entity: "asc" }, { sortOrder: "asc" }] });
  return (
    <div>
      <PageHeader title="Custom fields" description="Your own extra details on items, customers, sales, employees and suppliers - no programming needed." />
      <div className="space-y-6 p-6">
        <Card className="p-5">
          <FieldForm />
        </Card>
        <Card>
          {fields.length === 0 ? (
            <p className="p-5 text-sm text-slate-500">No custom fields yet. Examples: IMEI 2 on items, Date of birth on customers.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3">On</th>
                  <th className="px-4 py-3">Label</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {fields.map((f) => (
                  <tr key={f.id} className={f.isActive ? "" : "opacity-50"}>
                    <td className="px-4 py-2.5">{ENTITY_LABEL[f.entity]}</td>
                    <td className="px-4 py-2.5 font-medium">
                      {f.label} {f.required && <Badge tone="amber">Required</Badge>}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">
                      {TYPE_LABEL[f.type]}
                      {f.options.length > 0 && <span className="text-slate-400"> · {f.options.join(", ")}</span>}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <form action={toggleCustomField.bind(null, f.id)}>
                        <button className="text-sm text-indigo-600 hover:underline">{f.isActive ? "Hide" : "Show"}</button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>
    </div>
  );
}
