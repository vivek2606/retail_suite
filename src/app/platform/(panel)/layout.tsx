import Link from "next/link";
import { requirePlatformAdmin } from "@/lib/session";
import { signOutAction } from "@/app/sign-out";

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const { admin } = await requirePlatformAdmin();
  return (
    <div className="min-h-screen">
      <header className="flex items-center justify-between bg-slate-900 px-6 py-3 text-white">
        <Link href="/platform" className="font-semibold">
          Retail Suite <span className="ml-1 text-xs font-normal text-slate-400">control panel</span>
        </Link>
        <form action={signOutAction.bind(null, "/platform/login")} className="flex items-center gap-3 text-sm">
          <span className="text-slate-300">{admin.name}</span>
          <button className="rounded-md px-2 py-1 text-slate-300 hover:bg-slate-800 hover:text-white">Sign out</button>
        </form>
      </header>
      {children}
    </div>
  );
}
