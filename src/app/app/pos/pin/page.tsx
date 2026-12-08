import { requirePermission } from "@/lib/session";
import { ActionForm } from "@/components/action-form";
import { Card, Field, inputCls, PageHeader } from "@/components/ui";
import { setApprovalPin } from "../actions";

export default async function PinPage() {
  const ctx = await requirePermission("pos.approveDiscount");
  const has = await ctx.db.approvalPin.findUnique({ where: { userId: ctx.user.id }, select: { updatedAt: true } });
  return (
    <div>
      <PageHeader title="My approval PIN" description={`Cashiers may give up to ${ctx.settings.maxDiscountPctWithoutApproval}% discount on their own. For more, you type this PIN at the till - it works offline too.`} />
      <div className="p-6">
        <Card className="max-w-md p-5">
          <p className="mb-3 text-sm text-slate-600">{has ? `You set a PIN on ${has.updatedAt.toLocaleDateString("en-GB")}. Setting a new one replaces it.` : "You haven't set a PIN yet."}</p>
          <ActionForm action={setApprovalPin} submit="Save PIN">
            <Field label="New 6-digit PIN">
              <input name="pin" type="password" inputMode="numeric" maxLength={6} autoComplete="new-password" className={inputCls} />
            </Field>
            <Field label="Same PIN again">
              <input name="pin2" type="password" inputMode="numeric" maxLength={6} autoComplete="new-password" className={inputCls} />
            </Field>
          </ActionForm>
          <p className="mt-4 text-xs text-slate-500">Keep it to yourself. Every approval is recorded with your name on the sale.</p>
        </Card>
      </div>
    </div>
  );
}
