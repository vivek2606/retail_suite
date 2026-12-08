// The modules sold separately. Core is always on; the others are switched
// on per client in the provider's control panel. A module's pages, menu
// items and permissions appear only for clients that have it.

export type ModuleKey =
  | "core"
  | "pos"
  | "inventory"
  | "analytics"
  | "accounting"
  | "payroll"
  | "warranty"
  | "hirePurchase"
  | "loyalty"
  | "eInvoicing";

export type ModuleDef = {
  key: ModuleKey;
  name: string;
  description: string;
  requires: ModuleKey[];
  addOn?: boolean;
  available: boolean; // built yet
};

export const MODULES: ModuleDef[] = [
  { key: "core", name: "Core", description: "Branches, users and roles, settings, custom fields, audit log", requires: [], available: true },
  { key: "pos", name: "POS billing", description: "Tills with offline billing, receipts, payments, returns", requires: ["core", "inventory"], available: false },
  { key: "inventory", name: "Inventory", description: "Items, serial numbers, purchases, transfers, stock counts", requires: ["core"], available: false },
  { key: "analytics", name: "Sales analysis", description: "Dashboards and report builder", requires: ["core", "pos"], available: false },
  { key: "accounting", name: "Accounting", description: "Ledger, suppliers and customers, VAT, profit and loss per branch", requires: ["core"], available: false },
  { key: "payroll", name: "Payroll & HR", description: "Attendance, Nigerian deductions, payslips", requires: ["core"], available: false },
  { key: "warranty", name: "Warranty & service", description: "Warranty registration, service jobs, claims", requires: ["inventory"], addOn: true, available: false },
  { key: "hirePurchase", name: "Hire purchase", description: "Instalment sales and collections", requires: ["pos"], addOn: true, available: false },
  { key: "loyalty", name: "Loyalty", description: "Customer points and rewards", requires: ["pos"], addOn: true, available: false },
  { key: "eInvoicing", name: "E-invoicing", description: "Invoices sent to the tax authority's e-invoicing system", requires: ["pos"], addOn: true, available: false },
];

export const MODULE_BY_KEY = new Map(MODULES.map((m) => [m.key, m]));
export const isModuleKey = (k: string): k is ModuleKey => MODULE_BY_KEY.has(k as ModuleKey);

// A set of modules with everything each one needs added (core always).
export function withDependencies(keys: Iterable<string>): Set<ModuleKey> {
  const out = new Set<ModuleKey>(["core"]);
  const add = (k: ModuleKey) => {
    if (out.has(k) && k !== "core") return;
    out.add(k);
    for (const r of MODULE_BY_KEY.get(k)?.requires ?? []) add(r);
  };
  for (const k of keys) if (isModuleKey(k)) add(k);
  return out;
}

// Modules that would stop working if `key` were switched off.
export function dependents(key: ModuleKey, enabled: Set<ModuleKey>): ModuleKey[] {
  return MODULES.filter((m) => enabled.has(m.key) && m.requires.includes(key)).map((m) => m.key);
}
