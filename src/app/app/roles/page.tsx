import { requirePermission } from "@/lib/session";
import { PERMISSIONS } from "@/lib/permissions";
import { Badge, Card, PageHeader } from "@/components/ui";
import { RoleForm } from "./role-form";

export default async function RolesPage() {
  const ctx = await requirePermission("roles.manage");
  const roles = await ctx.db.role.findMany({ orderBy: [{ isOwner: "desc" }, { name: "asc" }], include: { _count: { select: { users: true } } } });
  // Only the permissions of this business's modules.
  const groups: { group: string; items: { key: string; label: string }[] }[] = [];
  for (const p of PERMISSIONS.filter((x) => ctx.has(x.module))) {
    let g = groups.find((x) => x.group === p.group);
    if (!g) groups.push((g = { group: p.group, items: [] }));
    g.items.push({ key: p.key, label: p.label });
  }
  return (
    <div>
      <PageHeader title="Roles & permissions" description="What each role may do. Give each user one role." />
      <div className="space-y-6 p-6">
        <Card className="p-5">
          <h2 className="mb-3 text-sm font-semibold text-slate-800">Add a role</h2>
          <RoleForm groups={groups} />
        </Card>
        <Card className="divide-y divide-slate-100">
          {roles.map((r) => (
            <details key={r.id} className="group p-4">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2">
                <span className="font-medium">
                  {r.name} {r.isOwner && <Badge tone="indigo">All permissions</Badge>}
                </span>
                <span className="flex items-center gap-3 text-sm text-slate-500">
                  {r._count.users} user{r._count.users === 1 ? "" : "s"}
                  <span className="text-indigo-600 group-open:hidden">{r.isOwner ? "View" : "Edit"}</span>
                </span>
              </summary>
              <div className="mt-4">
                <RoleForm role={r} groups={groups} />
              </div>
            </details>
          ))}
        </Card>
      </div>
    </div>
  );
}
