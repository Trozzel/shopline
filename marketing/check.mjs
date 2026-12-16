// Run against the public preview. No shop workspace or Stripe keys are needed.
import assert from "node:assert/strict";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright-core"
);
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("response", (response) => {
    if (response.status() >= 400) errors.push(response.url());
  });
  await page.goto(process.env.TEST_WEB_URL || "http://127.0.0.1:4173/");
  await page.evaluate(() => document.fonts.ready);
  for (const width of [1440, 1024, 821, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 910 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "Overflow at " + width,
    );
    if (process.env.SCREENSHOT_DIR) {
      await page.screenshot({
        path: process.env.SCREENSHOT_DIR + "/p" + width + ".png",
        fullPage: true,
      });
    }
  }
  await page.getByText("Try a sample job").click();
  await page.getByText("Approve $240").click();
  await page.getByText("Decline", { exact: true }).last().click();
  const result = page.locator("output");
  assert.match(await result.innerText(), /approved.*declined.*\$240/s);
  await page.getByText("Approve $110").click();
  assert.match(await result.innerText(), /\$350/);
  await page.getByText("Start over").click();
  await page.waitForFunction(() =>
    document.querySelector("output").textContent.includes("$0"),
  );
  for (const summary of [
    "The estimate",
    "The customer link",
    "The job board",
  ]) {
    await page.locator("summary").filter({ hasText: summary }).click();
    await page.waitForFunction(() => {
      const img = document.querySelector(".screen img");
      return (
        img.src.endsWith(
          document.querySelector(".views details[open]").dataset.image,
        ) && img.naturalWidth > 0
      );
    });
  }
  for (const link of await page.locator("[data-video]").all()) {
    await link.click();
    await page.locator("dialog[open]").waitFor();
    await page.waitForFunction(
      () => document.querySelector("video").readyState >= 2,
      undefined,
      { timeout: 8000 },
    );
    await page.keyboard.press("Escape");
    await page.locator("dialog").waitFor({ state: "hidden" });
  }
  await page.getByText("How much does Shopline cost?").click();
  await page.getByText(/Plans and pricing/).waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Landing page, sample decisions, screenshots, videos and FAQ passed.",
  );
} finally {
  await browser.close();
}
