"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ArrowLeftRight, Building2, ClipboardCheck, ClipboardList, FileText, History, Home, KeyRound, ListPlus, LogOut, Menu, MonitorSmartphone, Package, PackagePlus, Receipt, ScanBarcode, Settings, ShieldCheck, ShoppingCart, Store, UserRound, Users, X } from "lucide-react";
import type { NavGroup } from "@/lib/nav";

const ICONS = { Home, Store, Users, ShieldCheck, ListPlus, Settings, History, ShoppingCart, Receipt, FileText, UserRound, MonitorSmartphone, KeyRound, Package, ScanBarcode, PackagePlus, ClipboardList, ArrowLeftRight, ClipboardCheck, Building2 };

export function Sidebar({ appName, logoUrl, groups, userName, roleName, signOut }: { appName: string; logoUrl: string | null; groups: NavGroup[]; userName: string; roleName: string; signOut: () => Promise<void> }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const hrefs = groups.flatMap((g) => g.items.map((i) => i.href));
  const best = hrefs.filter((h) => path === h || path.startsWith(`${h}/`)).sort((a, b) => b.length - a.length)[0];
  const active = (href: string) => href === best;
  const nav = (
    <nav className="flex-1 space-y-5 overflow-y-auto p-3">
      {groups.map((g) => (
        <div key={g.label || "top"}>
          {g.label && <div className="mb-1 px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{g.label}</div>}
          {g.items.map((i) => {
            const Icon = ICONS[i.icon as keyof typeof ICONS] ?? Home;
            return (
              <Link
                key={i.href}
                href={i.href}
                onClick={() => setOpen(false)}
                className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm ${active(i.href) ? "bg-[color-mix(in_srgb,var(--brand)_12%,white)] font-medium text-[var(--brand)]" : "text-slate-700 hover:bg-slate-100"}`}
              >
                <Icon className="h-4 w-4" /> {i.label}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
  const brand = (
    <div className="flex h-14 items-center gap-2.5 border-b border-slate-200 px-4">
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logoUrl} alt="" className="h-8 w-8 rounded-lg object-contain" />
      ) : (
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--brand)] text-sm font-bold text-white">{appName.slice(0, 1).toUpperCase()}</span>
      )}
      <span className="truncate font-semibold text-slate-900">{appName}</span>
    </div>
  );
  const foot = (
    <form action={signOut} className="flex items-center justify-between border-t border-slate-200 p-3 text-sm">
      <span className="min-w-0">
        <span className="block truncate font-medium text-slate-800">{userName}</span>
        <span className="block truncate text-xs text-slate-500">{roleName}</span>
      </span>
      <button className="rounded-md p-2 text-slate-500 hover:bg-slate-100" aria-label="Sign out" title="Sign out">
        <LogOut className="h-4 w-4" />
      </button>
    </form>
  );
  return (
    <>
      <div className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-slate-200 bg-white px-4 lg:hidden">
        <button onClick={() => setOpen(true)} aria-label="Menu" className="rounded-md p-1.5 hover:bg-slate-100">
          <Menu className="h-5 w-5" />
        </button>
        <span className="font-semibold">{appName}</span>
      </div>
      {open && <div className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden" onClick={() => setOpen(false)} />}
      <aside className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"}`}>
        <button onClick={() => setOpen(false)} className="absolute right-2 top-3 rounded-md p-1.5 hover:bg-slate-100 lg:hidden" aria-label="Close menu">
          <X className="h-5 w-5" />
        </button>
        {brand}
        {nav}
        {foot}
      </aside>
    </>
  );
}
