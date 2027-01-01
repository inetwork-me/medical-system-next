"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { Link, useRouter } from "@/i18n/navigation"
import { Icon } from "@/components/ds/icon"
import { toast } from "@/components/ds/toast"
import { MobileActionBar, PageContainer, PageHeader } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { blankDoctor, setupOf } from "./data"
import { gradeLabel } from "./doctor/settings"
import { doctorHref } from "./href"
import { useDoctorFormLists, saveDoctor, type FieldProblem } from "./new-source"
import { DoctorProfileForm, EMPTY_PROFILE, focusInvalid, profileFields, useProfileForm, validateProfile, type ProfileErrors, type ProfileForm } from "./profile-form"
import { SetupChecklist } from "./setup-checklist"
import { addDoctor, useDoctors } from "./store"

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "doctor"

/**
 * Doctors · New doctor: the profile form beside the 280px "Before they can be booked" checklist (above the form on
 * tablet / mobile). Cancel (→ list) · Create doctor (→ the new doctor's page + "doctor-created" toast). The doctor
 * can't be booked until all 5 steps are done; weekly hours are set on the Schedule tab afterwards.
 */
export function NewDoctorPage() {
  const t = useTranslations("doctors.newDoctor")
  const tp = useTranslations("doctors.profile")
  const tn = useTranslations("shell.nav")
  const doctors = useDoctors()
  const router = useRouter()
  const { form, set: setValue, tried, setTried } = useProfileForm(() => EMPTY_PROFILE)
  const lists = useDoctorFormLists()
  const [saving, setSaving] = React.useState(false)
  const [failure, setFailure] = React.useState<string>()
  // What the server refused (a used SCFHS number, extension or email, a value it does not accept); it clears when the field changes.
  const [refused, setRefused] = React.useState<Partial<Record<keyof ProfileForm, FieldProblem>>>({})
  const set: typeof setValue = (k, v) => {
    setValue(k, v)
    setRefused((r) => {
      if (!(k in r)) return r
      return Object.fromEntries(Object.entries(r).filter(([key]) => key !== k))
    })
  }
  const refusedText = (k: keyof ProfileForm, p: FieldProblem) =>
    p === "required" ? tp("required") : p === "invalid" ? tp("fieldInvalid") : k === "scfhs" ? tp("scfhsTaken") : k === "ext" ? tp("extTaken") : tp("emailTaken")
  const errors: ProfileErrors = tried ? validateProfile(form, tp) : {}
  for (const [k, p] of Object.entries(refused) as [keyof ProfileForm, FieldProblem][]) if (!errors[k]) errors[k] = refusedText(k, p)
  const base = blankDoctor("draft", { scfhs: "" })
  const draft = { ...base, ...profileFields(form, base, gradeLabel), name: { en: form.nameEn, ar: form.nameAr } }
  const done = setupOf({ ...draft, credentials: [{ ...base.credentials[0], number: form.scfhs.trim().toUpperCase() }] })

  const create = async () => {
    setTried(true)
    if (Object.keys(validateProfile(form, tp)).length) return focusInvalid()
    if (lists) {
      if (saving) return
      setSaving(true)
      setFailure(undefined)
      const res = await saveDoctor(form)
      if (res.ok) {
        // The button stays switched off until the page changes, so a second press cannot save twice.
        toast.success(t("toast"), { description: t("toastText") })
        // The doctor's own page is not on the API yet, so the real session goes back to the list.
        router.push("/doctors")
        return
      }
      setSaving(false)
      if (res.kind === "fields") {
        setRefused(res.fields)
        return focusInvalid()
      }
      setFailure(res.kind === "limit" ? tp("userLimit") : tp("saveFailed"))
      requestAnimationFrame(() => document.querySelector("[role=alert]")?.scrollIntoView({ block: "center", behavior: "smooth" }))
      return
    }
    let key = slug(form.nameEn)
    while (doctors.some((d) => d.key === key)) key += "-2"
    const blank = blankDoctor(key, { scfhs: form.scfhs.trim().toUpperCase() })
    addDoctor({ ...blank, ...profileFields(form, blank, gradeLabel) })
    toast.success(t("toast"), { description: t("toastText") })
    router.push(doctorHref(key))
  }
  const cancel = (
    <Button variant="outline" asChild>
      <Link href="/doctors">{t("cancel")}</Link>
    </Button>
  )
  const submit = (
    <Button onClick={create} disabled={saving} aria-busy={saving || undefined}>
      <Icon name="tick-circle" size={24} />
      {t("create")}
    </Button>
  )

  return (
    <>
      <PageTitle title={t("title")} crumbs={[{ label: tn("doctors"), href: "/doctors" }]} back="/doctors" />
      <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
        <Button variant="ghost" size="icon" asChild>
          <Link href="/doctors" aria-label={t("back")}>
            <Icon name="arrow-left" size={24} />
          </Link>
        </Button>
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{t("title")}</h1>
      </div>
      <PageContainer className="max-md:pb-28">
        <PageHeader
          className="max-md:hidden"
          actions={
            <>
              {cancel}
              {submit}
            </>
          }
        />
        <div className="@container/new">
          <div className="flex flex-col gap-4 md:gap-6 @5xl/new:flex-row @5xl/new:items-start">
            <SetupChecklist done={done} unconnected={lists ? ["licence"] : undefined} className="@5xl/new:order-2 @5xl/new:w-70 @5xl/new:shrink-0" />
            <div className="min-w-0 flex-1 @5xl/new:order-1">
              <DoctorProfileForm form={form} set={set} errors={errors} lists={lists} failure={failure} />
            </div>
          </div>
        </div>
      </PageContainer>
      <MobileActionBar>
        {cancel}
        {submit}
      </MobileActionBar>
    </>
  )
}
