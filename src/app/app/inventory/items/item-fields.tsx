import type { CustomFieldDef, Item } from "@prisma/client";
import { CustomFieldInputs } from "@/components/custom-field-inputs";
import { Field, inputCls } from "@/components/ui";

// The item form's inputs (new and edit).
export function ItemFields({ item, defs, categories, pricesIncludeVat }: { item?: Item; defs: CustomFieldDef[]; categories: string[]; pricesIncludeVat: boolean }) {
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <Field label="Name">
        <input name="name" defaultValue={item?.name} required placeholder="e.g. Samsung Galaxy A15 128GB" className={inputCls} />
      </Field>
      <Field label="SKU (your item code)">
        <input name="sku" defaultValue={item?.sku} required className={`${inputCls} uppercase`} />
      </Field>
      <Field label="Barcode" help="Scan it here.">
        <input name="barcode" defaultValue={item?.barcode ?? ""} className={inputCls} />
      </Field>
      <Field label="Brand">
        <input name="brand" defaultValue={item?.brand ?? ""} className={inputCls} />
      </Field>
      <Field label="Category">
        <input name="category" list="item-categories" defaultValue={item?.category ?? ""} placeholder="Phones, TVs, Fridges…" className={inputCls} />
        <datalist id="item-categories">
          {categories.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </Field>
      <Field label={`Selling price (₦${pricesIncludeVat ? ", VAT included" : ", before VAT"})`}>
        <input name="sellPrice" defaultValue={item ? Number(item.sellPrice).toFixed(2) : ""} required inputMode="decimal" className={inputCls} />
      </Field>
      <Field label="Warranty (months)" help="Starts on the day of sale. 0 = none.">
        <input name="warrantyMonths" type="number" min={0} defaultValue={item?.warrantyMonths ?? 0} className={inputCls} />
      </Field>
      <Field label="Reorder when stock falls to">
        <input name="reorderLevel" type="number" min={0} defaultValue={item?.reorderLevel ?? 0} className={inputCls} />
      </Field>
      <div className="space-y-2 pt-6 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" name="isSerialised" defaultChecked={item?.isSerialised} /> Each unit has a serial number / IMEI
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="vatExempt" defaultChecked={item?.vatExempt} /> VAT exempt
        </label>
      </div>
      <CustomFieldInputs defs={defs} values={item?.custom} />
      {item && (
        <Field label="Status">
          <select name="isActive" defaultValue={item.isActive ? "on" : "off"} className={inputCls}>
            <option value="on">On sale</option>
            <option value="off">Discontinued</option>
          </select>
        </Field>
      )}
    </div>
  );
}

export async function itemCategories(db: { item: { findMany: (a: object) => Promise<{ category: string | null }[]> } }) {
  return (await db.item.findMany({ where: { category: { not: null } }, distinct: ["category"], select: { category: true } })).map((c) => c.category!).sort();
}
