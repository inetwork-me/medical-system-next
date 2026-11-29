import { expect, test, type Page } from "@playwright/test"

import ar from "../messages/ar/auth.json"
import en from "../messages/en/auth.json"

/**
 * The real password reset (AUTH-06 to AUTH-09), against a running front-end and API. Skipped unless E2E_API=1 and E2E_BASE_URL are set.
 *
 *   E2E_API=1 E2E_BASE_URL=http://demo.localhost:3010 npx playwright test e2e/password-reset-api.spec.ts --project=desktop
 *
 * The front-end must run with HIS_AUTH_MODE=api and the API must be the one of the same tenant address. The code goes by email and a test cannot
 * read it, so these tests ask for codes for addresses that match no account (the API answers exactly as for a real one: that is the point of
 * the silent behaviour) and drive the wrong-code, resend, back-link and Arabic paths. The right-code path and the save of the new password
 * are covered by the API tests. Each test uses a fresh made-up address, because the API caps the codes asked per address and account.
 */
const enabled = !!process.env.E2E_API && !!process.env.E2E_BASE_URL

test.describe.configure({ mode: "serial" })
test.skip(!enabled, "set E2E_API=1 and E2E_BASE_URL to run the password reset tests against a real API")
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "one project is enough and it keeps the API rate limit calm")
})

let counter = 0
const fresh = () => `reset-e2e-${Date.now().toString(36)}-${counter++}@example.test`
const freshMobile = () => "0559" + String(Math.floor(100000 + Math.random() * 899999))

async function toCodePage(page: Page, identifier = fresh(), locale: "en" | "ar" = "en") {
  await page.goto(`/${locale}/forgot-password`)
  await page.locator("input[autocomplete=username]").fill(identifier)
  await page.getByRole("button", { name: (locale === "en" ? en : ar).forgot.submit, exact: true }).click()
  await page.waitForURL(new RegExp(`/${locale}/forgot-password/verify`))
}

test("the forgot page checks what was typed before it asks the API", async ({ page }) => {
  await page.goto("/en/forgot-password")
  await page.getByRole("button", { name: en.forgot.submit, exact: true }).click()
  await expect(page.getByText(en.errors.required)).toBeVisible()
  await page.locator("input[autocomplete=username]").fill("not a login")
  await page.getByRole("button", { name: en.forgot.submit, exact: true }).click()
  await expect(page.getByText(en.errors.identifier)).toBeVisible()
  await expect(page).toHaveURL(/\/en\/forgot-password$/)
})

test("an address with no account goes on to the code page like any other, with no demo box", async ({ page }) => {
  const email = fresh()
  await toCodePage(page, email)
  await expect(page.getByRole("heading", { name: en.otp.reset.title })).toBeVisible()
  // The email is shown as typed; the demo box of the mock is gone (D10).
  await expect(page.getByText(email)).toBeVisible()
  await expect(page.getByText(en.otp.demo)).toHaveCount(0)
  await expect(page.getByText(en.otp.demoFill)).toHaveCount(0)
  // The wait before a resend is the API's.
  await expect(page.getByText(en.otp.resendIn)).toBeVisible()
})

test("a typed mobile gets the line that the code went to the email on the account", async ({ page }) => {
  await toCodePage(page, freshMobile())
  await expect(page.getByText(en.otp.reset.subtitleAccount)).toBeVisible()
  await expect(page.getByText(en.otp.demo)).toHaveCount(0)
})

test("wrong codes count down from the API, then the code is dead and the person stays on the page", async ({ page }) => {
  await toCodePage(page)
  const otp = page.getByLabel(en.otp.label)
  await otp.fill("000001")
  await expect(page.getByRole("alert").filter({ hasText: /2 tries left/ })).toBeVisible()
  await otp.fill("")
  await otp.fill("000002")
  await expect(page.getByRole("alert").filter({ hasText: /1 try left/ })).toBeVisible()
  await otp.fill("")
  await otp.fill("000003")
  await expect(page.getByRole("alert").filter({ hasText: en.otp.noTriesLeft })).toBeVisible()
  // Unlike sign-in, the person is not sent away: Resend (after the wait) is the way on.
  await expect(page).toHaveURL(/\/en\/forgot-password\/verify$/)
  await expect(page.getByText(en.otp.resendIn)).toBeVisible()
})

test("an incomplete code is refused before the API is asked", async ({ page }) => {
  await toCodePage(page)
  let asked = false
  page.on("request", (r) => {
    if (r.url().includes("/api/auth/password/verify")) asked = true
  })
  await page.getByRole("button", { name: en.otp.reset.submit, exact: true }).click()
  await expect(page.getByText(en.otp.incomplete)).toBeVisible()
  expect(asked).toBe(false)
})

test("keeps no challenge or token in storage, the readable cookies or the address", async ({ page }) => {
  await toCodePage(page)
  expect(page.url()).not.toMatch(/[0-9a-f]{40,}/)
  const dump = await page.evaluate(() => ({
    local: JSON.stringify(Object.entries(localStorage)),
    session: JSON.stringify(Object.entries(sessionStorage)),
    cookie: document.cookie,
  }))
  for (const where of [dump.local, dump.session, dump.cookie]) {
    expect(where).not.toMatch(/[0-9a-f]{40,}/)
    expect(where).not.toMatch(/his_reset/)
  }
})

test("the back links go where the story says", async ({ page }) => {
  await toCodePage(page)
  await page.getByRole("link", { name: en.common.back, exact: true }).click()
  await expect(page).toHaveURL(/\/en\/forgot-password$/)
  await page.getByRole("link", { name: en.common.backToSignIn, exact: true }).click()
  await expect(page).toHaveURL(/\/en\/login$/)
})

test("the code page without a reset in progress goes back to the start", async ({ page }) => {
  await page.goto("/en/forgot-password/verify")
  await expect(page).toHaveURL(/\/en\/forgot-password$/)
})

test("the new password page without a valid reset is refused by the API and goes back to the start", async ({ page }) => {
  await page.goto("/en/forgot-password/new")
  await page.locator("input[type=password]").nth(0).fill("Abcdefg1x")
  await page.locator("input[type=password]").nth(1).fill("Abcdefg1x")
  await page.getByRole("button", { name: en.newPassword.submit, exact: true }).click()
  await expect(page).toHaveURL(/\/en\/forgot-password$/)
})

test("the new password page checks the rules and the confirmation first", async ({ page }) => {
  await page.goto("/en/forgot-password/new")
  await page.locator("input[type=password]").nth(0).fill("weak")
  await page.locator("input[type=password]").nth(1).fill("different")
  await page.getByRole("button", { name: en.newPassword.submit, exact: true }).click()
  await expect(page.getByText(en.errors.weak)).toBeVisible()
  await expect(page.getByText(en.errors.mismatch)).toBeVisible()
  await expect(page).toHaveURL(/\/en\/forgot-password\/new$/)
})

test("the done page is static and goes to sign in", async ({ page }) => {
  await page.goto("/en/forgot-password/done")
  await expect(page.getByRole("heading", { name: en.done.resetTitle })).toBeVisible()
  await page.getByRole("link", { name: en.common.goToSignIn }).click()
  await expect(page).toHaveURL(/\/en\/login/)
})

test("the code page in Arabic is right to left and shows no English", async ({ page }) => {
  await toCodePage(page, freshMobile(), "ar")
  expect(await page.evaluate(() => document.documentElement.dir)).toBe("rtl")
  await expect(page.getByRole("heading", { name: ar.otp.reset.title })).toBeVisible()
  await expect(page.getByText(ar.otp.reset.subtitleAccount)).toBeVisible()
  await expect(page.getByText(ar.otp.resendIn)).toBeVisible()
  await expect(page.getByText(ar.otp.demo)).toHaveCount(0)
  await page.getByLabel(ar.otp.label).fill("000001")
  await expect(page.getByRole("alert").filter({ hasText: ar.otp.wrong.split("{")[0] })).toBeVisible()
})

test("the new password page in Arabic is right to left", async ({ page }) => {
  await page.goto("/ar/forgot-password/new")
  expect(await page.evaluate(() => document.documentElement.dir)).toBe("rtl")
  await expect(page.getByRole("heading", { name: ar.newPassword.title })).toBeVisible()
  await expect(page.getByText(ar.newPassword.rules.history)).toBeVisible()
})
