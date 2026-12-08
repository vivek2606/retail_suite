import { requirePermission } from "@/lib/session";
import { activeFields } from "@/lib/custom-fields";
import { ActionForm } from "@/components/action-form";
import { Card, PageHeader } from "@/components/ui";
import { saveItem } from "../../actions";
import { itemCategories, ItemFields } from "../item-fields";

export default async function NewItemPage() {
  const ctx = await requirePermission("inventory.items");
  const [defs, categories] = await Promise.all([activeFields(ctx.db, "ITEM"), itemCategories(ctx.db)]);
  return (
    <div>
      <PageHeader title="Add an item" description="Stock comes in through Goods received; this sets up the item and its price." />
      <div className="p-6">
        <Card className="p-5">
          <ActionForm action={saveItem.bind(null, null)} submit="Add item">
            <ItemFields defs={defs} categories={categories} pricesIncludeVat={ctx.settings.pricesIncludeVat} />
          </ActionForm>
        </Card>
      </div>
    </div>
  );
}
