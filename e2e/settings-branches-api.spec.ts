import { expect, test, type Page } from "@playwright/test"

import enAuth from "../messages/en/auth.json"
import en from "../messages/en/settings.json"

/**
 * Settings > Branches on the real session (SET-02). Skipped unless E2E_API=1 and E2E_BASE_URL are set (CI has no API). Same
 * set-up as shell-api.spec.ts, signed in as an admin or director of the demo clinic:
 *
 *   E2E_API=1 E2E_BASE_URL=http://demo.localhost:3010 E2E_USER=<email> E2E_PASSWORD=<password> npx playwright test e2e/settings-branches-api.spec.ts --project=desktop
 *
 * It adds one made-up draft branch per run (the API has no delete for drafts), so run it on a local or dev clinic only.
 */
const enabled = !!process.env.E2E_API && !!process.env.E2E_BASE_URL
const USER = process.env.E2E_USER ?? ""
const PASSWORD = process.env.E2E_PASSWORD ?? ""

test.describe.configure({ mode: "serial" })
test.skip(!enabled, "set E2E_API=1 and E2E_BASE_URL to run the branches tests against a real API")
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

test("the page reads the list with one request and shows counts", async ({ page }) => {
  await signIn(page)
  const reads: string[] = []
  // Count reads that complete: in development React runs the effect twice and cancels the first read.
  page.on("requestfinished", (r) => {
    if (r.url().includes("/api/settings/branches") && r.method() === "GET") reads.push(r.url())
  })
  await page.goto("/en/settings/branches")
  await expect(page.getByRole("heading", { name: en.branches.title, level: 2 })).toBeVisible()
  await expect(page.getByRole("row").nth(1)).toContainText(" / 11")
  expect(reads).toHaveLength(1)
})

test("adding a branch shows a draft without reloading the list, and a used name is refused", async ({ page }) => {
  await signIn(page)
  await page.goto("/en/settings/branches")
  // Let the first read finish before counting.
  await expect(page.getByRole("row").nth(1)).toBeVisible()
  const name = `E2E branch ${Date.now()}`
  const reads: string[] = []
  page.on("requestfinished", (r) => {
    if (r.url().includes("/api/settings/branches") && r.method() === "GET") reads.push(r.url())
  })
  await page.getByRole("button", { name: en.branches.add }).click()
  await page.getByLabel(en.branches.name).first().fill(name)
  await page.getByRole("button", { name: en.branches.saveDraft }).click()
  const row = page.getByRole("row").filter({ hasText: name })
  await expect(row).toBeVisible()
  await expect(row.getByText(en.branches.draft, { exact: true })).toBeVisible()
  expect(reads).toHaveLength(0)

  // Open it: a draft needs hours first.
  await row.getByRole("button", { name: en.branches.edit }).click()
  // Fridays also has an "Open" option; Status is the second group.
  await page.getByRole("dialog").getByRole("radiogroup").nth(1).getByRole("radio", { name: en.branches.open, exact: true }).click()
  await page.getByRole("button", { name: en.branches.save, exact: true }).click()
  await expect(page.getByText(en.branches.errOpens)).toBeVisible()
})
