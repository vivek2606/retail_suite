import bcrypt from "bcryptjs";
import { z } from "zod";
import { platformTx } from "./db";
import { withDependencies } from "./modules";
import { STARTER_ROLES } from "./permissions";

// Sets up a new client: its modules, the starter roles, a head-office
// branch and its owner's login - all or nothing.
export const newTenantSchema = z.object({
  name: z.string().trim().min(2, "Enter the company name.").max(120),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/, "Workspace: 3-40 lowercase letters, digits or dashes."),
  appName: z.string().trim().max(60).optional(),
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#4f46e5"),
  plan: z.string().trim().max(60).optional(),
  modules: z.array(z.string()).default([]),
  ownerName: z.string().trim().min(2, "Enter the owner's name.").max(120),
  ownerEmail: z.email("Enter the owner's email.").transform((e) => e.toLowerCase()),
  ownerPassword: z.string().min(8, "Password: at least 8 characters."),
});
export type NewTenant = z.input<typeof newTenantSchema>;

export async function createTenant(input: NewTenant, actor: string) {
  const d = newTenantSchema.parse(input);
  const modules = withDependencies(d.modules);
  const passwordHash = await bcrypt.hash(d.ownerPassword, 10);
  return platformTx(async (tx) => {
    if (await tx.tenant.findUnique({ where: { slug: d.slug }, select: { id: true } })) throw new Error(`The workspace "${d.slug}" is taken.`);
    const tenant = await tx.tenant.create({
      data: { name: d.name, slug: d.slug, appName: d.appName || d.name, primaryColor: d.primaryColor, plan: d.plan || null },
    });
    await tx.tenantModule.createMany({ data: [...modules].map((module) => ({ tenantId: tenant.id, module })) });
    for (const r of STARTER_ROLES)
      await tx.role.create({ data: { tenantId: tenant.id, name: r.name, isOwner: !!r.isOwner, permissions: r.permissions } });
    const owner = await tx.role.findFirstOrThrow({ where: { tenantId: tenant.id, isOwner: true } });
    await tx.branch.create({ data: { tenantId: tenant.id, code: "HQ", name: "Head office" } });
    await tx.user.create({
      data: { tenantId: tenant.id, name: d.ownerName, email: d.ownerEmail, passwordHash, roleId: owner.id, allBranches: true },
    });
    await tx.auditLog.create({
      data: { tenantId: tenant.id, actor, action: "created", entity: "workspace", entityId: tenant.id, details: `Modules: ${[...modules].join(", ")}` },
    });
    return tenant;
  });
}
