import { expect, test, type Page } from "@playwright/test"

import ar from "../messages/ar/common.json"
import arShell from "../messages/ar/shell.json"
import en from "../messages/en/common.json"
import enAuth from "../messages/en/auth.json"
import enDash from "../messages/en/dashboard.json"
import enShell from "../messages/en/shell.json"

/**
 * The app shell and the entry route on the real session (DASH-01, DASH-02). Skipped unless E2E_API=1 and E2E_BASE_URL are set
 * (CI has no API). Same set-up as sign-in-api.spec.ts:
 *
 *   E2E_API=1 E2E_BASE_URL=http://demo.localhost:3010 E2E_USER=<email> E2E_PASSWORD=<password> npx playwright test e2e/shell-api.spec.ts --project=desktop
 *
 * In api mode the modules the shell reads from (Patients, Notifications, Appointments, Messages) are not on the API yet, so the
 * search, the bell and the count pills are visible and switched off (D49) and no sample data shows as real.
 */
const enabled = !!process.env.E2E_API && !!process.env.E2E_BASE_URL
const USER = process.env.E2E_USER ?? ""
const PASSWORD = process.env.E2E_PASSWORD ?? ""
const SAMPLE = ["Khaled", "Fahad Al-Dosari", "Sultan Al-Mutairi", "Maha Saleh", "Lab results ready", "Possible duplicate", "khaled.m@clinic.sa", "Cardiologist"]

test.describe.configure({ mode: "serial" })
test.skip(!enabled, "set E2E_API=1 and E2E_BASE_URL to run the shell tests against a real API")
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "one project is enough and it keeps the API rate limit calm")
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

test("the entry route sends a signed-out visitor to sign in and the root to the default language", async ({ page }) => {
  await page.goto("/")
  await expect(page).toHaveURL(/\/en(\/login)?$/)
  await page.goto("/en")
  await expect(page).toHaveURL(/\/en\/login$/)
  await page.goto("/ar")
  await expect(page).toHaveURL(/\/ar\/login$/)
})

test("the entry route sends a signed-in visitor to the dashboard", async ({ page }) => {
  await signIn(page)
  await page.goto("/")
  await expect(page).toHaveURL(/\/en\/dashboard$/)
  await page.goto("/en")
  await expect(page).toHaveURL(/\/en\/dashboard$/)
  await page.goto("/ar")
  await expect(page).toHaveURL(/\/ar\/dashboard$/)
})

for (const [locale, t] of [
  ["en", en],
  ["ar", ar],
] as const) {
  test(`the shell shows no sample data and says "${t.availability.notAvailable}" (${locale})`, async ({ page }, testInfo) => {
    await signIn(page)
    await page.goto(`/${locale}/dashboard`)
    const header = page.locator("header").first()
    // Search: visible, switched off, labelled; the panel never opens and no patients or recent searches show.
    const search = header.getByRole("button", { name: new RegExp(t.availability.notAvailable) }).first()
    await expect(search).toBeDisabled()
    // Bell: switched off, no unread dot.
    const bell = header.getByRole("button", { name: new RegExp(t.availability.notAvailable) }).last()
    await expect(bell).toBeDisabled()
    await expect(header.locator("span.bg-primary.rounded-full")).toHaveCount(0)
    // Hovering the search shows the label as a tooltip.
    await header.locator("[data-unavailable]").first().hover()
    await expect(page.getByRole("tooltip").getByText(t.availability.notAvailable)).toBeVisible()
    // Count pills: none next to Appointments or Messages in the sidebar.
    await expect(page.locator('aside a[href$="/appointments"] span.rounded-full')).toHaveCount(0)
    await expect(page.locator('aside a[href$="/messages"] span.rounded-full')).toHaveCount(0)
    // Dashboard widgets keep their frame and say it too; no sample numbers, names or appointments.
    const body = page.locator("main")
    await expect(body.getByText(t.availability.notAvailable)).toHaveCount(8)
    for (const title of [enDash.visits.title, enDash.attention.title, enDash.appointments.title, enDash.beds.title]) {
      if (locale === "en") await expect(body.getByRole("heading", { name: title })).toBeVisible()
    }
    const text = await page.locator("body").innerText()
    for (const s of SAMPLE) expect(text).not.toContain(s)
    await page.screenshot({ path: testInfo.outputPath(`shell-${locale}.png`), fullPage: true })
    await testInfo.attach(`shell-${locale}`, { path: testInfo.outputPath(`shell-${locale}.png`), contentType: "image/png" })
  })
}

test("the language button keeps the page and the query, and saves the language on the account", async ({ page }) => {
  await signIn(page)
  await page.goto("/en/dashboard?x=1")
  const save = page.waitForResponse((r) => r.url().endsWith("/api/me/language") && r.request().method() === "PUT")
  await page.locator("header").first().getByRole("button", { name: en.language.switchLabel }).click()
  expect((await save).status()).toBe(200)
  await expect(page).toHaveURL(/\/ar\/dashboard\?x=1$/)
})

for (const [locale, t, help] of [
  ["en", en, enShell.nav.help],
  ["ar", ar, arShell.nav.help],
] as const) {
  test(`Help stays visible and switched off, and /profile opens My account (${locale})`, async ({ page }) => {
    await signIn(page)
    await page.goto(`/${locale}/profile`)
    await expect(page).toHaveURL(new RegExp(`/${locale}/settings/account$`))
    const off = `${help} · ${t.availability.notAvailable}`
    await expect(page.locator("aside").getByRole("button", { name: off, exact: true })).toBeDisabled()
    await expect(page.locator('a[href$="/help"]')).toHaveCount(0)
    await page.locator("header button[aria-haspopup=menu]").last().click()
    const item = page.getByRole("menuitem", { name: new RegExp(help) })
    await expect(item).toHaveAttribute("aria-disabled", "true")
    await expect(item).toContainText(t.availability.notAvailable)
  })
}
