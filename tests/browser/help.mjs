export async function openKwits(page, street, path = "/") {
  await page.goto(street.sites.kwits + path);
  await page.waitForFunction(() => window.__kwits?.ready, null, { timeout: 15000 });
}
export async function findWayOut(page, street) {
  await openKwits(page, street);
  await page.getByRole("button", { name: "Find a way out" }).click();
  await page.getByRole("button", { name: /Ask all four/ }).click();
  await page.waitForFunction(() => window.__kwits.table.found && !window.__kwits.assistant.busy, null, { timeout: 60000 });
}
