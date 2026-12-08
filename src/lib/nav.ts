import type { ModuleKey } from "./modules";

// The client app's menu. An item shows only when the client has its module
// and the user holds its permission; items of modules still being built
// show as "coming soon" on the home page instead.
export type NavItem = { href: string; label: string; icon: string; module: ModuleKey; permission?: string };
export type NavGroup = { label: string; items: NavItem[] };

export const NAV: NavGroup[] = [
  { label: "", items: [{ href: "/app", label: "Home", icon: "Home", module: "core" }] },
  {
    label: "Administration",
    items: [
      { href: "/app/branches", label: "Branches", icon: "Store", module: "core", permission: "branches.manage" },
      { href: "/app/users", label: "Users", icon: "Users", module: "core", permission: "users.manage" },
      { href: "/app/roles", label: "Roles & permissions", icon: "ShieldCheck", module: "core", permission: "roles.manage" },
      { href: "/app/custom-fields", label: "Custom fields", icon: "ListPlus", module: "core", permission: "customFields.manage" },
      { href: "/app/settings", label: "Settings", icon: "Settings", module: "core", permission: "settings.manage" },
      { href: "/app/audit", label: "Audit log", icon: "History", module: "core", permission: "audit.view" },
    ],
  },
];

export function visibleNav(has: (m: ModuleKey) => boolean, can: (p: string) => boolean): NavGroup[] {
  return NAV.map((g) => ({ ...g, items: g.items.filter((i) => has(i.module) && (!i.permission || can(i.permission))) })).filter((g) => g.items.length);
}
