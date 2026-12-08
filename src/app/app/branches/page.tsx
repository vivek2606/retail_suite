import { requirePermission } from "@/lib/session";
import { Badge, Card, PageHeader } from "@/components/ui";
import { BranchForm } from "./branch-form";

export default async function BranchesPage() {
  const ctx = await requirePermission("branches.manage");
  const branches = await ctx.db.branch.findMany({ orderBy: [{ isActive: "desc" }, { code: "asc" }], include: { _count: { select: { users: true } } } });
  return (
    <div>
      <PageHeader title="Branches" description="Shops and warehouses. Stock, tills and staff belong to a branch." />
      <div className="space-y-6 p-6">
        <Card className="p-5">
          <h2 className="mb-3 text-sm font-semibold text-slate-800">Add a branch</h2>
          <BranchForm />
        </Card>
        <Card className="divide-y divide-slate-100">
          {branches.map((b) => (
            <details key={b.id} className="group p-4">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
                <span>
                  <span className="mr-2 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs">{b.code}</span>
                  <span className="font-medium">{b.name}</span>
                  {b.address && <span className="ml-2 text-sm text-slate-500">{b.address}</span>}
                </span>
                <span className="flex items-center gap-2">
                  {b.isWarehouse && <Badge tone="indigo">Warehouse</Badge>}
                  {!b.isActive && <Badge tone="rose">Closed</Badge>}
                  <span className="text-sm text-indigo-600 group-open:hidden">Edit</span>
                </span>
              </summary>
              <div className="mt-4">
                <BranchForm branch={b} />
              </div>
            </details>
          ))}
        </Card>
      </div>
    </div>
  );
}
