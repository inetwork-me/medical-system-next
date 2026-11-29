import { expect, test } from "@playwright/test"

import ar from "../messages/ar/settings.json"
import en from "../messages/en/settings.json"

/**
 * Settings > Roles in the sample build (mock mode, the static export CI serves): the matrix, cell cycling, the View
 * dependency, the locked Admin role and New role. The real-API checks are in settings-roles-api.spec.ts.
 */
for (const [locale, t] of [
  ["en", en.roles],
  ["ar", ar.roles],
] as const) {
  test.describe(`roles (${locale})`, () => {
    test("opens on Reception with the matrix, in the right direction", async ({ page, baseURL }, testInfo) => {
      test.skip(testInfo.project.name !== "desktop", "the matrix is the desktop layout")
      await page.context().addCookies([{ name: "ms_session", value: "1", url: baseURL! }])
      await page.goto(`/${locale}/settings/roles/`)
      await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr")
      await expect(page.getByRole("columnheader").filter({ visible: true }).first()).toBeVisible()
      await expect(page.getByRole("button", { name: t.new }).filter({ visible: true }).first()).toBeVisible()
    })

    test("New role refuses an empty name", async ({ page, baseURL }, testInfo) => {
      test.skip(testInfo.project.name !== "desktop", "the header buttons are the desktop layout")
      await page.context().addCookies([{ name: "ms_session", value: "1", url: baseURL! }])
      await page.goto(`/${locale}/settings/roles/`)
      // Retry the click until the dialog opens: a click before hydration does nothing.
      await expect(async () => {
        await page.getByRole("button", { name: t.new }).filter({ visible: true }).first().click()
        await expect(page.getByRole("dialog")).toBeVisible({ timeout: 2_000 })
      }).toPass({ timeout: 20_000 })
      await page.getByRole("button", { name: t.create }).click()
      await expect(page.getByText(t.errName)).toBeVisible()
    })
  })
}

test("a cell cycles and Save role clears the unsaved dot (sample build)", async ({ page, baseURL }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "the matrix is the desktop layout")
  await page.context().addCookies([{ name: "ms_session", value: "1", url: baseURL! }])
  await page.goto("/en/settings/roles/?role=nurse")
  const cell = page.getByRole("button", { name: /Billing . Create: No access/ })
  await expect(async () => {
    await cell.click()
    await expect(page.getByRole("button", { name: /Billing . Create: All branches/ })).toBeVisible({ timeout: 2_000 })
  }).toPass({ timeout: 20_000 })
  // Create needs View: View is on too, and the role shows unsaved changes.
  await expect(page.getByRole("button", { name: /Billing . View: All branches/ })).toBeVisible()
  await expect(page.getByText(en.roles.unsaved).filter({ visible: true }).first()).toBeVisible()
  await page.getByRole("button", { name: en.roles.save }).click()
  await expect(page.getByRole("img", { name: en.roles.unsaved })).toHaveCount(0)
})

test("the Admin role cannot be edited (sample build)", async ({ page, baseURL }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "the matrix is the desktop layout")
  await page.context().addCookies([{ name: "ms_session", value: "1", url: baseURL! }])
  await page.goto("/en/settings/roles/?role=admin")
  await expect(page.getByText(en.roles.lockedNote).filter({ visible: true }).first()).toBeVisible()
  await expect(page.getByRole("button", { name: en.roles.save })).toBeDisabled()
  await expect(page.getByRole("button", { name: /Patients . View/ })).toHaveCount(0)
})
