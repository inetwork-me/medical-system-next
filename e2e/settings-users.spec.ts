import { expect, test } from "@playwright/test"

import ar from "../messages/ar/settings.json"
import en from "../messages/en/settings.json"

/**
 * Settings > Users in the sample build (mock mode, the static export CI serves): the tiles, search, Show more and the
 * Invite dialog's checks, in English and Arabic. The real-API checks are in settings-users-api.spec.ts.
 */
for (const [locale, t] of [
  ["en", en],
  ["ar", ar],
] as const) {
  test.describe(`users (${locale})`, () => {
    test("opens with the tiles, the search box and the right direction", async ({ page, baseURL }, testInfo) => {
      test.skip(testInfo.project.name !== "desktop", "the table is the desktop layout")
      await page.context().addCookies([{ name: "ms_session", value: "1", url: baseURL! }])
      await page.goto(`/${locale}/settings/users/`)
      await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr")
      await expect(page.getByPlaceholder(t.users.search)).toBeVisible()
      await expect(page.getByText(t.users.invitedTile).filter({ visible: true }).first()).toBeVisible()
    })

    test("Invite user checks the form before it sends", async ({ page, baseURL }, testInfo) => {
      test.skip(testInfo.project.name !== "desktop", "the header buttons are the desktop layout")
      await page.context().addCookies([{ name: "ms_session", value: "1", url: baseURL! }])
      await page.goto(`/${locale}/settings/users/`)
      // Retry the click until the dialog opens: a click before hydration does nothing.
      await expect(async () => {
        await page.getByRole("button", { name: t.users.invite }).filter({ visible: true }).first().click()
        await expect(page.getByRole("dialog")).toBeVisible({ timeout: 2_000 })
      }).toPass({ timeout: 20_000 })
      await page.getByRole("button", { name: t.invite.send }).click()
      await expect(page.getByText(t.invite.errName)).toBeVisible()
      await expect(page.getByText(t.invite.errRole)).toBeVisible()
    })
  })
}

test("search narrows the list and Show more adds rows (sample build)", async ({ page, baseURL }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "the table is the desktop layout")
  await page.context().addCookies([{ name: "ms_session", value: "1", url: baseURL! }])
  await page.goto("/en/settings/users/")
  const rows = page.locator("tbody tr").filter({ visible: true })
  await expect(rows).toHaveCount(7)
  await page.getByRole("button", { name: en.users.showMore }).filter({ visible: true }).first().click()
  await expect(rows).toHaveCount(27)
  await page.getByPlaceholder(en.users.search).fill("zzzz-nobody")
  await expect(page.getByText(en.users.none)).toBeVisible()
})
