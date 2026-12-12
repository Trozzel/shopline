import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright-core"
);
const web = process.env.TEST_WEB_URL;
if (!web) throw Error("Set TEST_WEB_URL to the disposable frontend origin");
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  headless: true,
});
try {
  const page = await browser.newPage();
  await page.goto(web);
  await page.getByRole("button", { name: "Create one" }).click();
  for (const [name, value] of Object.entries({
    shopName: "Browser QA",
    display_name: "Mechanic",
    state: "NY",
    email: randomUUID() + "@example.test",
    password: randomUUID(),
  }))
    await page.locator('[name="' + name + '"]').fill(value);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await page.getByRole("button", { name: "New job" }).click();
  for (const [name, value] of Object.entries({
    first_name: "Robin",
    last_name: "Driver",
    phone: "555-0101",
    year: "2024",
    make: "Acura",
    model: "Integra",
    color: "Black",
    plate: "TEST",
    mileage: "45000",
  }))
    await page.locator('[name="' + name + '"]').fill(value);
  await page.getByRole("button", { name: "Add request" }).click();
  await page.locator("textarea").nth(0).fill("Brake squeal");
  await page.locator("textarea").nth(1).fill("Belt squeal");
  await page.getByRole("button", { name: "Create job" }).click();
  await page.getByRole("button", { name: /Robin Driver/ }).click();
  for (const title of ["Brake squeal", "Belt squeal"]) {
    await page
      .locator("article")
      .filter({ hasText: title })
      .getByRole("button", { name: "Create service" })
      .click();
    await page.locator('[name="labor_description"]').fill(title);
    await page.getByRole("dialog").locator('[name="price"]').fill("100");
    await page.getByRole("button", { name: "Create proposal" }).click();
    await page.getByRole("dialog").waitFor({ state: "hidden" });
  }
  await page
    .getByRole("button", { name: "Issue replacement customer link" })
    .click();
  const link = await page
    .getByLabel("Customer link", { exact: true })
    .inputValue();
  await page.getByRole("button", { name: "All jobs" }).click();
  await page
    .getByText("2 requests waiting on a customer", { exact: true })
    .waitFor();
  const mobile = await browser.newPage({
    viewport: { width: 390, height: 844 },
  });
  await mobile.goto(link);
  await mobile.getByRole("button", { name: "Approve $100.00" }).first().click();
  await mobile.getByText("Proposal approved").waitFor();
  await mobile.getByRole("button", { name: "Decline" }).click();
  await mobile.getByText("Proposal declined").waitFor();
  await mobile
    .getByLabel("Job message", { exact: true })
    .fill("Please call before pickup.");
  await mobile.getByRole("button", { name: "Send message" }).click();
  await mobile.getByText("Please call before pickup.").waitFor();
  assert.ok(
    await mobile.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await page.reload();
  await page.getByRole("button", { name: /Robin Driver.*1 unread/ }).click();
  await page.getByRole("button", { name: "Open messages" }).click();
  await page.getByText("Please call before pickup.").waitFor();
  const belt = page.locator("article").filter({
    has: page.getByLabel("Status for Belt squeal"),
  });
  await belt.getByText("Revise proposal").click();
  await belt.getByLabel("Revised work description").fill("Replace belt");
  await belt.getByLabel("Revised price").fill("85");
  await belt.getByRole("button", { name: "Issue revised proposal" }).click();
  const source = belt.getByLabel("Approval source for Belt squeal");
  await source.waitFor();
  assert.equal(await source.inputValue(), "");
  const record = belt.getByRole("button", { name: "Record approval for $85.00" });
  await record.click();
  assert.equal(await source.evaluate((select) => select.validity.valueMissing), true);
  await source.selectOption("PHONE");
  await record.click();
  await record.waitFor({ state: "hidden" });
  assert.equal(await belt.getByLabel("Status for Belt squeal").inputValue(), "APPROVED");
  console.log("Mechanic desktop and customer mobile browser checks passed.");
} finally {
  await browser.close();
}
