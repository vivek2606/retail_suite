import { requirePermission } from "@/lib/session";
import { Badge, Card, PageHeader } from "@/components/ui";
import { UserForm } from "./user-form";

export default async function UsersPage() {
  const ctx = await requirePermission("users.manage");
  const [users, roles, branches] = await Promise.all([
    ctx.db.user.findMany({ orderBy: [{ isActive: "desc" }, { name: "asc" }], include: { role: true, branches: { include: { branch: { select: { code: true } } } } } }),
    ctx.db.role.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    ctx.db.branch.findMany({ where: { isActive: true }, orderBy: { code: "asc" }, select: { id: true, code: true, name: true } }),
  ]);
  const branchOptions = branches.map((b) => ({ id: b.id, label: `${b.code} ${b.name}` }));
  return (
    <div>
      <PageHeader title="Users" description="Who can sign in, their role and their branches." />
      <div className="space-y-6 p-6">
        <Card className="p-5">
          <h2 className="mb-3 text-sm font-semibold text-slate-800">Add a user</h2>
          <UserForm roles={roles} branches={branchOptions} />
        </Card>
        <Card className="divide-y divide-slate-100">
          {users.map((u) => (
            <details key={u.id} className="group p-4">
              <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2">
                <span>
                  <span className="font-medium">{u.name}</span> <span className="text-sm text-slate-500">{u.email}</span>
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  <Badge tone={u.role.isOwner ? "indigo" : "slate"}>{u.role.name}</Badge>
                  <span className="text-xs text-slate-500">{u.allBranches ? "All branches" : u.branches.map((b) => b.branch.code).join(", ")}</span>
                  {!u.isActive && <Badge tone="rose">Inactive</Badge>}
                  <span className="text-sm text-indigo-600 group-open:hidden">Edit</span>
                </span>
              </summary>
              <div className="mt-4">
                <UserForm
                  user={{ id: u.id, name: u.name, email: u.email, phone: u.phone, roleId: u.roleId, allBranches: u.allBranches, isActive: u.isActive, branchIds: u.branches.map((b) => b.branchId) }}
                  roles={roles}
                  branches={branchOptions}
                />
              </div>
            </details>
          ))}
        </Card>
      </div>
    </div>
  );
}
