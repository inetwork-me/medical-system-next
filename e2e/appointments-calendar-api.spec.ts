import { expect, test, type Page } from "@playwright/test"

import enAuth from "../messages/en/auth.json"
import en from "../messages/en/appointments.json"

/**
 * Appointments > Calendar on the real session (APT-01). Skipped unless E2E_API=1 and E2E_BASE_URL are set (CI has no API). Same
 * set-up as shell-api.spec.ts, signed in as a receptionist, doctor or admin of the demo clinic that has made-up appointments:
 *
 *   E2E_API=1 E2E_BASE_URL=http://demo.localhost:3010 E2E_USER=<email> E2E_PASSWORD=<password> npx playwright test e2e/appointments-calendar-api.spec.ts --project=desktop
 *
 * Read-only: it opens the calendar, switches views and opens an appointment's details; it changes nothing.
 */
const enabled = !!process.env.E2E_API && !!process.env.E2E_BASE_URL
const USER = process.env.E2E_USER ?? ""
const PASSWORD = process.env.E2E_PASSWORD ?? ""

test.describe.configure({ mode: "serial" })
test.skip(!enabled, "set E2E_API=1 and E2E_BASE_URL to run the calendar tests against a real API")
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

test("the day view reads the day's appointments from the API", async ({ page }) => {
  await signIn(page)
  const reads: string[] = []
  page.on("requestfinished", (r) => {
    if (r.url().includes("/api/appointments") && r.method() === "GET") reads.push(r.url())
  })
  await page.goto("/en/appointments")
  await expect(page.getByRole("button", { name: en.calendar.nextDay })).toBeVisible()
  await expect(page.getByText(en.calendar.loadError)).toHaveCount(0)
  expect(reads.some((u) => new URL(u).pathname.endsWith("/api/appointments"))).toBeTruthy()
})

test("switching to Week and Month keeps the page and the URL in step", async ({ page }) => {
  await signIn(page)
  await page.goto("/en/appointments")
  await page.getByRole("button", { name: en.calendar.nextDay }).click()
  await page.getByRole("radio", { name: en.calendar.week }).or(page.getByRole("button", { name: en.calendar.week })).first().click()
  await expect(page).toHaveURL(/view=week/)
  await page.getByRole("radio", { name: en.calendar.month }).or(page.getByRole("button", { name: en.calendar.month })).first().click()
  await expect(page).toHaveURL(/view=month/)
  await expect(page.getByText(en.calendar.loadError)).toHaveCount(0)
})

test("an appointment opens its details sheet and closes again", async ({ page }) => {
  await signIn(page)
  await page.goto("/en/appointments")
  const first = page.locator("button[role=listitem][aria-label]").first()
  test.skip((await first.count()) === 0, "the demo clinic has no appointment on this day")
  await first.click()
  await expect(page.getByRole("dialog")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toHaveCount(0)
})
