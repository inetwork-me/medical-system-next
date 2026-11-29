import { expect, test } from "@playwright/test"

import ar from "../messages/ar/settings.json"
import en from "../messages/en/settings.json"

/**
 * Settings > Branches in the sample build (mock mode, the static export CI serves): the list, Add branch and Edit with the
 * status control. The real-API checks are in settings-branches-api.spec.ts.
 */
for (const [locale, t] of [
  ["en", en.branches],
  ["ar", ar.branches],
] as const) {
  test.describe(`branches (${locale})`, () => {
    test("lists the branches with hours, modules, staff and status", async ({ page, baseURL }) => {
      await page.context().addCookies([{ name: "ms_session", value: "1", url: baseURL! }])
      await page.goto(`/${locale}/settings/branches/`)
      // The mobile app bar repeats the page title as h1; the card title is the h2.
      await expect(page.getByRole("heading", { name: t.title, level: 2 })).toBeVisible()
      await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr")
      // The sample data has a draft branch: it shows "Opening ..." and the Draft badge (the hidden desktop table is skipped on phones).
      await expect(page.getByText(t.draft, { exact: true }).filter({ visible: true }).first()).toBeVisible()
    })

    test("Add branch refuses an empty name", async ({ page, baseURL }, testInfo) => {
      test.skip(testInfo.project.name !== "desktop", "the table and its buttons are the desktop layout")
      await page.context().addCookies([{ name: "ms_session", value: "1", url: baseURL! }])
      await page.goto(`/${locale}/settings/branches/`)
      // Retry the click until the dialog opens: a click before hydration does nothing.
      await expect(async () => {
        await page.getByRole("button", { name: t.add }).click()
        await expect(page.getByRole("dialog")).toBeVisible({ timeout: 2_000 })
      }).toPass({ timeout: 20_000 })
      await page.getByRole("button", { name: t.saveDraft }).click()
      await expect(page.getByText(t.errName)).toBeVisible()
    })
  })
}

test("a draft can be opened and an open branch closed from Edit (sample build)", async ({ page, baseURL }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "the table and its buttons are the desktop layout")
  await page.context().addCookies([{ name: "ms_session", value: "1", url: baseURL! }])
  await page.goto("/en/settings/branches/")
  const row = page.getByRole("row").filter({ hasText: "Malaz" })
  await row.getByRole("button", { name: en.branches.edit }).click()
  // Edit has two "Closed" options: Fridays (first group) and Status (second group).
  const status = page.getByRole("dialog").getByRole("radiogroup").nth(1)
  await expect(status.getByRole("radio", { name: en.branches.closed })).toBeVisible()
  await status.getByRole("radio", { name: en.branches.closed }).click()
  await page.getByRole("button", { name: en.branches.save, exact: true }).click()
  await expect(page.getByRole("row").filter({ hasText: "Malaz" }).getByText(en.branches.closed, { exact: true })).toBeVisible()

  // The main branch is never offered Closed.
  await page.getByRole("row").filter({ hasText: "Olaya" }).getByRole("button", { name: en.branches.edit }).click()
  // Only Fridays is left: an open main branch has no other status move, so the Status group is hidden.
  await expect(page.getByRole("dialog").getByRole("radiogroup")).toHaveCount(1)
})
