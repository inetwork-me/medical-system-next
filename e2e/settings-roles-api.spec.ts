import { expect, test, type Page } from "@playwright/test"

import enAuth from "../messages/en/auth.json"
import en from "../messages/en/settings.json"

/**
 * Settings > Roles on the real session (SET-06). Skipped unless E2E_API=1 and E2E_BASE_URL are set (CI has no API). Same
 * set-up as settings-branches-api.spec.ts, signed in as an admin or director of the demo clinic:
 *
 *   E2E_API=1 E2E_BASE_URL=http://demo.localhost:3010 E2E_USER=<email> E2E_PASSWORD=<password> npx playwright test e2e/settings-roles-api.spec.ts --project=desktop
 *
 * It adds one made-up role per run (the API has no delete for roles), so run it on a local or dev clinic only.
 */
const enabled = !!process.env.E2E_API && !!process.env.E2E_BASE_URL
const USER = process.env.E2E_USER ?? ""
const PASSWORD = process.env.E2E_PASSWORD ?? ""

test.describe.configure({ mode: "serial" })
test.skip(!enabled, "set E2E_API=1 and E2E_BASE_URL to run the roles tests against a real API")
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "one project keeps the API rate limit calm")
})

async function signIn(page: Page) {
  await page.goto("/en/login")
  await page.locator("input[autocomplete=username]").fill(USER)
  await page.locator("input[type=password]").fill(PASSWORD)
  await page.getByRole("button", { name: enAuth.login.submit, exact: true }).click()
  await Promise.race([page.waitForURL(/\/(en|ar)\/(dashboard|login\/branch|login\/verify)/), page.waitForTimeout(15_000)])
  if (/\/login\/branch/.test(page.url())) {
    await page.getByRole("radio").first().click()
    await page.getByRole("button", { name: enAuth.branch.submit, exact: true }).click()
    await page.waitForURL(/\/(en|ar)\/dashboard/)
  }
}

test("the page reads the roles with one request and shows members", async ({ page }) => {
  await signIn(page)
  const reads: string[] = []
  // Count reads that complete: in development React runs the effect twice and cancels the first read.
  page.on("requestfinished", (r) => {
    if (r.url().includes("/api/settings/roles") && r.method() === "GET") reads.push(r.url())
  })
  await page.goto("/en/settings/roles")
  await expect(page.getByRole("button", { name: en.roles.save })).toBeVisible()
  await expect(page.getByRole("button", { name: /Reception/ }).filter({ visible: true }).first()).toBeVisible()
  expect(reads).toHaveLength(1)
})

test("Admin is locked and the side nav has no sample dots", async ({ page }) => {
  await signIn(page)
  await page.goto("/en/settings/roles?role=admin")
  await expect(page.getByRole("button", { name: en.roles.save })).toBeDisabled()
  await expect(page.getByRole("img", { name: en.menu.needsAttention })).toHaveCount(0)
})

test("a new role is copied, selected and saved without reloading the list", async ({ page }) => {
  await signIn(page)
  await page.goto("/en/settings/roles")
  await expect(page.getByRole("button", { name: en.roles.save })).toBeVisible()
  const name = `E2E role ${Date.now()}`
  const reads: string[] = []
  page.on("requestfinished", (r) => {
    if (r.url().includes("/api/settings/roles") && r.method() === "GET") reads.push(r.url())
  })
  await page.getByRole("button", { name: en.roles.new }).filter({ visible: true }).first().click()
  await page.getByLabel(en.roles.name).first().fill(name)
  await page.getByRole("button", { name: en.roles.create }).click()
  await expect(page.getByRole("heading", { name, level: 2 })).toBeVisible()

  // Change a cell and save: the unsaved dot clears.
  await page.getByRole("button", { name: /Reports . View: No access/ }).click()
  await expect(page.getByText(en.roles.unsaved).filter({ visible: true }).first()).toBeVisible()
  await page.getByRole("button", { name: en.roles.save }).click()
  await expect(page.getByRole("img", { name: en.roles.unsaved })).toHaveCount(0)
  expect(reads).toHaveLength(0)

  // The same name again is refused.
  await page.getByRole("button", { name: en.roles.new }).filter({ visible: true }).first().click()
  await page.getByLabel(en.roles.name).first().fill(name)
  await page.getByRole("button", { name: en.roles.create }).click()
  await expect(page.getByText(en.roles.errNameUsed)).toBeVisible()
})
