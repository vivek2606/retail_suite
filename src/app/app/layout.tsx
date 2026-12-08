import type { Metadata } from "next";
import { requireTenantUser } from "@/lib/session";
import { visibleNav } from "@/lib/nav";
import { signOutAction } from "@/app/sign-out";
import { Sidebar } from "./sidebar";

export async function generateMetadata(): Promise<Metadata> {
  const { tenant } = await requireTenantUser();
  return { title: tenant.appName };
}

// The client's app: their name, logo and colour; menus by module and role.
export default async function TenantLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireTenantUser();
  return (
    <div className="lg:flex" style={{ ["--brand" as string]: ctx.tenant.primaryColor }}>
      <Sidebar
        appName={ctx.tenant.appName}
        logoUrl={ctx.tenant.logoUrl}
        groups={visibleNav(ctx.has, ctx.can)}
        userName={ctx.user.name}
        roleName={ctx.user.roleName}
        signOut={signOutAction.bind(null, "/login")}
      />
      <main className="min-w-0 flex-1">{children}</main>
    </div>
  );
}
