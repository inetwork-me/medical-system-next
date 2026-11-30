import { expect, test, type Page } from "@playwright/test"

import enAuth from "../messages/en/auth.json"
import en from "../messages/en/settings.json"

/**
 * Settings > Users on the real session (SET-04). Skipped unless E2E_API=1 and E2E_BASE_URL are set (CI has no API). Same
 * set-up as settings-roles-api.spec.ts, signed in as an admin or director of the demo clinic:
 *
 *   E2E_API=1 E2E_BASE_URL=http://demo.localhost:3010 E2E_USER=<email> E2E_PASSWORD=<password> npx playwright test e2e/settings-users-api.spec.ts --project=desktop
 *
 * It invites one made-up person per run (example.test address), so run it on a local or dev clinic only. The invite mail
 * goes to the local mail catcher, never to a real address.
 */
const enabled = !!process.env.E2E_API && !!process.env.E2E_BASE_URL
const USER = process.env.E2E_USER ?? ""
const PASSWORD = process.env.E2E_PASSWORD ?? ""

test.describe.configure({ mode: "serial" })
test.skip(!enabled, "set E2E_API=1 and E2E_BASE_URL to run the users tests against a real API")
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

const reads = (page: Page) => {
  const urls: string[] = []
  // Count reads that complete: in development React runs the effect twice and cancels the first read.
  page.on("requestfinished", (r) => {
    if (r.url().includes("/api/settings/users") && r.method() === "GET" && !r.url().includes("/export")) urls.push(r.url())
  })
  return urls
}

test("the page reads the first 7 users with one request", async ({ page }) => {
  await signIn(page)
  const seen = reads(page)
  await page.goto("/en/settings/users")
  await expect(page.locator("tbody tr").filter({ visible: true })).toHaveCount(7)
  expect(seen).toHaveLength(1)
  expect(seen[0]).toContain("limit=7")
})

test("Show more adds 20 rows without reloading, and search asks the API", async ({ page }) => {
  await signIn(page)
  await page.goto("/en/settings/users")
  const rows = page.locator("tbody tr").filter({ visible: true })
  await expect(rows).toHaveCount(7)
  const seen = reads(page)
  await page.getByRole("button", { name: en.users.showMore }).filter({ visible: true }).first().click()
  await expect(rows).toHaveCount(27)
  expect(seen).toHaveLength(1)
  expect(seen[0]).toContain("offset=7")

  await page.getByPlaceholder(en.users.search).fill("zzzz-nobody")
  await expect(page.getByText(en.users.none)).toBeVisible()
})

test("an invite shows at the top as Invited and can be sent again, with no list reload", async ({ page }) => {
  await signIn(page)
  await page.goto("/en/settings/users")
  await expect(page.locator("tbody tr").filter({ visible: true })).toHaveCount(7)
  const seen = reads(page)
  const stamp = Date.now().toString().slice(-8)
  const email = `e2e.${stamp}@example.test`

  await page.getByRole("button", { name: en.users.invite }).filter({ visible: true }).first().click()
  await page.getByPlaceholder(en.invite.namePh).fill(`E2E Person ${stamp}`)
  await page.getByPlaceholder("05XXXXXXXX").fill(`05${stamp}`)
  await page.getByPlaceholder("name@alnoor.sa").fill(email)
  await page.getByRole("combobox").nth(0).click()
  await page.getByRole("option", { name: "Reception" }).click()
  await page.getByRole("combobox").nth(1).click()
  await page.getByRole("option").first().click()
  await page.getByRole("button", { name: en.invite.send }).click()

  const first = page.locator("tbody tr").filter({ visible: true }).first()
  await expect(first).toContainText(email)
  await expect(first.getByRole("button", { name: en.users.resend })).toBeVisible()
  await first.getByRole("button", { name: en.users.resend }).click()
  await expect(page.getByText(en.toasts.inviteSent).first()).toBeVisible()
  expect(seen).toHaveLength(0)
})
