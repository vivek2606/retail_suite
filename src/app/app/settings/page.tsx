import { requirePermission } from "@/lib/session";
import { Card, PageHeader } from "@/components/ui";
import { SettingsForm } from "./settings-form";

export default async function SettingsPage() {
  const ctx = await requirePermission("settings.manage");
  return (
    <div>
      <PageHeader title="Settings" description="Tax, currency, receipts and approval limits for the whole business." />
      <div className="p-6">
        <Card className="max-w-4xl p-5">
          <SettingsForm s={ctx.settings} />
        </Card>
      </div>
    </div>
  );
}
