// End-to-end check of the till, including a full reload with no network.
const { chromium } = require("playwright");
// Run against the demo (npm run db:demo) and a production server (npm run build && npm start):
//   node e2e/till-offline.cjs        (screenshots go to $SHOTS if set)
const SHOTS = process.env.SHOTS ?? require("node:os").tmpdir();
const BASE = process.env.BASE_URL ?? "http://localhost:3000";

let PAGE;
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 820 } });
  const page = await ctx.newPage();
  PAGE = page;
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("dialog", (d) => d.accept());
  const step = (s) => console.log("•", s);

  await page.goto(`${BASE}/login`);
  await page.fill('input[name="workspace"]', "demo");
  await page.fill('input[name="email"]', "chidi@demo.test");
  await page.fill('input[name="password"]', "password123");
  await page.click('button[type="submit"], form button');
  await page.waitForURL(/\/app/);
  step("signed in as the Ikeja manager");

  await page.goto(`${BASE}/app/pos`);
  await page.getByText("Front counter").first().click();
  await page.waitForURL(/\/till\//);
  const tillUrl = page.url();
  await page.getByPlaceholder("e.g. Front desk PC").fill("Front desk PC");
  await page.getByRole("button", { name: "Set up this device" }).click();
  await page.getByText("Open the till").waitFor();
  step("device set up as till IKJ1");
  await page.getByPlaceholder("0.00").fill("25000");
  await page.getByRole("button", { name: "Open till" }).click();
  await page.getByPlaceholder("Scan barcode or serial").waitFor();
  step("till opened with ₦25,000 float");

  // Sale 1 (online): a phone by searching + picking its serial, and a power bank by "scanning" its barcode.
  const search = page.getByPlaceholder("Scan barcode or serial");
  await search.fill("galaxy a16");
  await page.getByRole("button", { name: /Samsung Galaxy A16/ }).first().click();
  const serialBox = page.getByPlaceholder("Scan or pick the serial / IMEI");
  const serial = await page.evaluate(() => document.querySelector('datalist[id^="serials-"] option')?.getAttribute("value"));
  await serialBox.fill(serial);
  await serialBox.press("Enter");
  await search.fill("6941059600011");
  await search.press("Enter");
  await page.screenshot({ path: `${SHOTS}/1-till-bill.png` });
  await page.getByRole("button", { name: /^Pay / }).click();
  // Split: card for most, cash for the rest with change.
  const amounts = page.getByLabel("Amount");
  await page.getByText("+ Split the payment").click();
  await amounts.nth(1).fill("250000");
  await amounts.nth(0).fill("70000");
  await page.getByPlaceholder("Customer name").fill("Ngozi Ade");
  await page.getByPlaceholder("Phone").fill("08031112222");
  await page.screenshot({ path: `${SHOTS}/2-payment.png` });
  await page.getByRole("button", { name: "Complete sale" }).click();
  await page.getByText(/Sale complete/).waitFor();
  const receipt1 = (await page.getByText(/Sale complete · /).textContent()).split("· ")[1];
  await page.screenshot({ path: `${SHOTS}/3-receipt-a4.png` });
  step(`online sale ${receipt1} with serial ${serial}, split card + cash`);
  await page.getByRole("button", { name: "New sale" }).click();
  await page.waitForTimeout(2500); // let it send and the service worker save the page

  // Now the internet goes down - and the page is reloaded (power cut, browser closed...).
  await ctx.setOffline(true);
  await page.reload();
  await page.getByPlaceholder("Scan barcode or serial").waitFor({ timeout: 15000 });
  step("reloaded with NO network: till still opens (service worker + IndexedDB)");
  await search.fill("ORA-USBC");
  await search.press("Enter");
  await search.fill("ORA-USBC");
  await search.press("Enter");
  // A 10% discount needs a manager's PIN - checked on the device, offline.
  await page.getByRole("button", { name: "Discount" }).click();
  await page.getByPlaceholder(/Amount \(₦\) or %/).fill("10%");
  await page.getByRole("button", { name: "Apply" }).click();
  await page.getByRole("button", { name: /^Pay / }).click();
  await page.locator("select").filter({ hasText: "Manager" }).selectOption({ label: "Chidi Okafor" });
  await page.getByPlaceholder("PIN").fill("135790");
  await page.getByRole("button", { name: "Approve" }).click();
  await page.getByText("Discount approved by Chidi Okafor").waitFor();
  await page.getByRole("button", { name: "Complete sale" }).click();
  await page.getByText(/Sale complete/).waitFor();
  const receipt2 = (await page.getByText(/Sale complete · /).textContent()).split("· ")[1];
  await page.getByRole("button", { name: "New sale" }).click();
  await page.getByText(/Offline - still selling/).waitFor();
  await page.getByText("1 to send").waitFor();
  await page.screenshot({ path: `${SHOTS}/4-offline-selling.png` });
  step(`offline sale ${receipt2} (manager PIN approved 10% discount offline), waiting to send`);

  // Internet back: it sends by itself.
  await ctx.setOffline(false);
  await page.getByRole("button", { name: /Online/ }).click();
  await page.waitForFunction(() => !document.body.innerText.includes("to send"), null, { timeout: 30000 });
  step("back online: the offline sale was sent");

  // Return the phone by its serial.
  await page.getByRole("button", { name: "Return" }).click();
  await page.getByPlaceholder(/Scan the unit's serial/).fill(serial);
  await page.getByRole("button", { name: "Find" }).click();
  await page.getByPlaceholder(/Reason/).fill("Faulty camera");
  await page.screenshot({ path: `${SHOTS}/5-return-by-serial.png` });
  await page.getByRole("button", { name: /^Refund / }).click();
  await page.getByText(/Refund done/).waitFor();
  step("phone returned by serial number");
  await page.getByRole("button", { name: "New sale" }).click();

  // Day end.
  await page.getByRole("button", { name: "Close till" }).click();
  await page.getByText("Cash expected in drawer").waitFor();
  await page.waitForTimeout(1500);
  const expected = await page.locator("tr", { hasText: "Cash expected in drawer" }).locator("td").nth(1).textContent();
  await page.getByLabel(/Cash counted/).fill(expected.replace(/[₦,]/g, ""));
  await page.screenshot({ path: `${SHOTS}/6-close-till.png` });
  await page.getByRole("button", { name: "Close till for the day" }).click();
  await page.getByText("Till closed").waitFor();
  step(`till closed, cash expected ${expected}, balanced`);
  await page.screenshot({ path: `${SHOTS}/7-z-report.png` });

  // Back office checks.
  await page.goto(`${BASE}/app/pos/sales?q=${receipt2}`);
  await page.getByText(receipt2).first().waitFor();
  await page.goto(`${BASE}/app/inventory/serials?q=${serial}`);
  await page.screenshot({ path: `${SHOTS}/8-serial-lookup.png`, fullPage: true });
  console.log("page errors:", errors.length ? errors : "none");
  await browser.close();
  console.log(JSON.stringify({ tillUrl, receipt1, receipt2, serial }));
})().catch(async (e) => {
  console.error("FAILED:", e.message);
  if (PAGE) { console.error("SCREEN:", (await PAGE.evaluate(() => document.body.innerText)).slice(0, 1500)); await PAGE.screenshot({ path: SHOTS + "/fail.png" }); }
  process.exit(1);
});
