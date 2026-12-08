import type { ModuleKey } from "./modules";

// What a role may do. Each permission belongs to a module: a client without
// that module never sees it (in roles, menus or pages).
export type Permission = { key: string; label: string; module: ModuleKey; group: string };

export const PERMISSIONS: Permission[] = [
  { key: "settings.manage", label: "Change company settings", module: "core", group: "Administration" },
  { key: "branches.manage", label: "Add and edit branches", module: "core", group: "Administration" },
  { key: "users.manage", label: "Add and edit users", module: "core", group: "Administration" },
  { key: "roles.manage", label: "Add and edit roles", module: "core", group: "Administration" },
  { key: "customFields.manage", label: "Add and edit custom fields", module: "core", group: "Administration" },
  { key: "audit.view", label: "See the audit log", module: "core", group: "Administration" },

  { key: "pos.sell", label: "Bill customers at the till", module: "pos", group: "POS billing" },
  { key: "pos.discount", label: "Give discounts (up to the limit in Settings)", module: "pos", group: "POS billing" },
  { key: "pos.approveDiscount", label: "Approve bigger discounts with a PIN", module: "pos", group: "POS billing" },
  { key: "pos.return", label: "Process returns and refunds", module: "pos", group: "POS billing" },
  { key: "pos.closeTill", label: "Close the till (day end), take over a till", module: "pos", group: "POS billing" },
  { key: "pos.viewSales", label: "See sales, receipts and till reports", module: "pos", group: "POS billing" },
  { key: "pos.manageTills", label: "Set up tills", module: "pos", group: "POS billing" },

  { key: "inventory.view", label: "See stock", module: "inventory", group: "Inventory" },
  { key: "inventory.items", label: "Add and edit items and prices", module: "inventory", group: "Inventory" },
  { key: "inventory.receive", label: "Receive goods", module: "inventory", group: "Inventory" },
  { key: "inventory.transfer", label: "Transfer stock between branches", module: "inventory", group: "Inventory" },
  { key: "inventory.adjust", label: "Adjust stock (counts, write-offs)", module: "inventory", group: "Inventory" },
  { key: "inventory.viewCost", label: "See cost prices and margins", module: "inventory", group: "Inventory" },

  { key: "analytics.view", label: "See sales reports", module: "analytics", group: "Sales analysis" },
  { key: "accounting.view", label: "See the accounts", module: "accounting", group: "Accounting" },
  { key: "accounting.post", label: "Post journals and payments", module: "accounting", group: "Accounting" },
  { key: "payroll.view", label: "See payroll and salaries", module: "payroll", group: "Payroll & HR" },
  { key: "payroll.run", label: "Run payroll", module: "payroll", group: "Payroll & HR" },
];

export const PERMISSION_KEYS = new Set(PERMISSIONS.map((p) => p.key));

// The permissions a client can use: those of its modules.
export const permissionsFor = (modules: Set<ModuleKey>) => PERMISSIONS.filter((p) => modules.has(p.module));

// Roles every new client starts with (editable, except Owner).
export const STARTER_ROLES: { name: string; isOwner?: boolean; permissions: string[] }[] = [
  { name: "Owner", isOwner: true, permissions: [] },
  { name: "Branch manager", permissions: ["pos.sell", "pos.discount", "pos.approveDiscount", "pos.return", "pos.closeTill", "pos.viewSales", "inventory.view", "inventory.receive", "inventory.transfer", "analytics.view"] },
  { name: "Cashier", permissions: ["pos.sell", "pos.discount"] },
  { name: "Storekeeper", permissions: ["inventory.view", "inventory.receive", "inventory.transfer"] },
  { name: "Accountant", permissions: ["pos.viewSales", "accounting.view", "accounting.post", "analytics.view", "inventory.view", "inventory.viewCost"] },
];
