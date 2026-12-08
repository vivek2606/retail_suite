import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireTenantUser } from "@/lib/session";
import { TillApp } from "./till-app";

export const metadata: Metadata = { title: "Till" };

// The till, full screen. Kept on the device by the service worker
// (public/sw.js), so it opens and sells with no internet.
export default async function TillPage({ params }: { params: Promise<{ tillId: string }> }) {
  const ctx = await requireTenantUser();
  if (!ctx.has("pos") || !ctx.can("pos.sell")) notFound();
  const { tillId } = await params;
  const till = await ctx.db.till.findUnique({ where: { id: tillId }, select: { id: true, branchId: true, isActive: true } });
  if (!till || !till.isActive || !ctx.inBranch(till.branchId)) notFound();
  return (
    <TillApp
      tillId={till.id}
      me={{ id: ctx.user.id, name: ctx.user.name, canDiscount: ctx.can("pos.discount"), canReturn: ctx.can("pos.return"), canClose: ctx.can("pos.closeTill") }}
    />
  );
}
