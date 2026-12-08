import type { ModuleKey } from "./modules";

// The client app's menu. An item shows only when the client has its module
// and the user holds its permission; items of modules still being built
// show as "coming soon" on the home page instead.
export type NavItem = { href: string; label: string; icon: string; module: ModuleKey; permission?: string };
export type NavGroup = { label: string; items: NavItem[] };

export const NAV: NavGroup[] = [
  { label: "", items: [{ href: "/app", label: "Home", icon: "Home", module: "core" }] },
  {
    label: "Point of sale",
    items: [
      { href: "/app/pos", label: "Open a till", icon: "ShoppingCart", module: "pos", permission: "pos.sell" },
      { href: "/app/pos/sales", label: "Sales & receipts", icon: "Receipt", module: "pos", permission: "pos.viewSales" },
      { href: "/app/pos/sessions", label: "Till reports", icon: "FileText", module: "pos", permission: "pos.viewSales" },
      { href: "/app/pos/customers", label: "Customers", icon: "UserRound", module: "pos", permission: "pos.viewSales" },
      { href: "/app/pos/tills", label: "Tills", icon: "MonitorSmartphone", module: "pos", permission: "pos.manageTills" },
      { href: "/app/pos/pin", label: "My approval PIN", icon: "KeyRound", module: "pos", permission: "pos.approveDiscount" },
    ],
  },
  {
    label: "Inventory",
    items: [
      { href: "/app/inventory", label: "Items & stock", icon: "Package", module: "inventory", permission: "inventory.view" },
      { href: "/app/inventory/serials", label: "Serial & warranty lookup", icon: "ScanBarcode", module: "inventory", permission: "inventory.view" },
      { href: "/app/inventory/receipts", label: "Goods received", icon: "PackagePlus", module: "inventory", permission: "inventory.receive" },
      { href: "/app/inventory/purchases", label: "Purchase orders", icon: "ClipboardList", module: "inventory", permission: "inventory.receive" },
      { href: "/app/inventory/transfers", label: "Transfers", icon: "ArrowLeftRight", module: "inventory", permission: "inventory.transfer" },
      { href: "/app/inventory/counts", label: "Stock counts", icon: "ClipboardCheck", module: "inventory", permission: "inventory.adjust" },
      { href: "/app/inventory/suppliers", label: "Suppliers", icon: "Building2", module: "inventory", permission: "inventory.receive" },
    ],
  },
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
