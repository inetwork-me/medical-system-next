"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { VALID, type OrgIdentity } from "@/lib/org"
import { Field } from "@/components/ds/field"
import { Icon, type IconName } from "@/components/ds/icon"
import { DatePicker } from "@/components/ds/pickers"
import { EmptyState, SkeletonRow } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { canEditSection } from "./access"
import { daysBetween } from "./checks"
import { SET_TODAY } from "./data"
import { SettingsFrame } from "./frame"
import { useGeneralSource, type GeneralSource } from "./general-source"
import { Note, SetCard, useUserText } from "./parts"

const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

/** A PNG logo must be at least this many pixels on its shorter side (the server checks the same). */
const MIN_LOGO_PX = 512

/** A text field with a leading icon (phone, email, website). */
function IconInput({ icon, value, onChange, ...c }: { icon: IconName; value: string; onChange: (v: string) => void } & Omit<React.ComponentProps<"input">, "onChange" | "value">) {
  return (
    <div className="relative" dir="ltr">
      <Icon name={icon} size={18} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
      <Input {...c} dir="ltr" value={value} onChange={(e) => onChange(e.target.value)} className="ps-9 text-start" />
    </div>
  )
}

/** Reads the pixel size of a PNG in the browser; an SVG has no fixed size and passes. */
function bigEnough(file: File, url: string): Promise<boolean> {
  if (file.type !== "image/png") return Promise.resolve(true)
  return new Promise((resolve) => {
    const img = new window.Image()
    img.onload = () => resolve(Math.min(img.naturalWidth, img.naturalHeight) >= MIN_LOGO_PX)
    img.onerror = () => resolve(false)
    img.src = url
  })
}

/**
 * Settings · General: Identity (logo + Upload, the name in the current language — each language edits its own name — and
 * the short name used as the SMS sender), Legal and licences (CR, VAT, MOH licence + expiry, CCHI, NPHIES provider ID: checked
 * here, then printed on invoices, claims and documents), Contact (phone, email, website, main branch). Header: Save changes.
 * A new logo is a preview until Save, like every other field.
 */
export function GeneralPage() {
  const { t } = useUserText()
  const tc = useTranslations("common.actions")
  const source = useGeneralSource()
  const edit = canEditSection("general")
  // The page shell shows at once; the cards fill in when the centre arrives.
  if (source.state === "loading") {
    return (
      <SettingsFrame section="general">
        {[0, 1, 2].map((i) => (
          <SetCard key={i}>
            <SkeletonRow cells={[40, 70, 50]} className="border-b-0" />
            <SkeletonRow cells={[60, 40, 30]} className="border-b-0" />
          </SetCard>
        ))}
      </SettingsFrame>
    )
  }
  if (source.state === "error") {
    return (
      <SettingsFrame section="general">
        <EmptyState icon="danger" title={t("general.loadError")} actions={<Button onClick={source.reload}>{tc("tryAgain")}</Button>} />
      </SettingsFrame>
    )
  }
  return <GeneralBody source={source} edit={edit} />
}

function GeneralBody({ source, edit }: { source: GeneralSource; edit: boolean }) {
  const x = useUserText()
  const { t, locale } = x
  const ta = useTranslations("common.availability")
  const { saved, branches } = source
  const lang = locale === "ar" ? "ar" : "en"
  const [f, setF] = React.useState<OrgIdentity>(saved)
  const [logoFile, setLogoFile] = React.useState<File | null>(null)
  const [tried, setTried] = React.useState(false)
  const [failed, setFailed] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const fileRef = React.useRef<HTMLInputElement>(null)
  const set = <K extends keyof OrgIdentity>(k: K, v: OrgIdentity[K]) => setF((o) => ({ ...o, [k]: v }))

  const errors: Partial<Record<keyof OrgIdentity, string>> = {
    name: !f.name[lang].trim() ? t("general.errName") : undefined,
    short: !f.short[lang].trim() ? t("general.errShort") : f.short[lang].length > 20 ? t("general.errShortLong") : undefined,
    cr: !VALID.cr(f.cr) ? t("general.errCr") : undefined,
    vat: !VALID.vat(f.vat) ? t("general.errVat") : undefined,
    moh: !VALID.moh(f.moh) ? t("general.errMoh") : undefined,
    mohExpires: !f.mohExpires ? t("general.errMohExpires") : undefined,
    cchi: !VALID.cchi(f.cchi) ? t("general.errCchi") : undefined,
    nphies: !VALID.nphies(f.nphies) ? t("general.errNphies") : undefined,
    phone: !VALID.phone(f.phone) ? t("general.errPhone") : undefined,
    email: !VALID.email(f.email) ? t("general.errEmail") : undefined,
    website: !VALID.website(f.website) ? t("general.errWebsite") : undefined,
  }
  const invalid = Object.values(errors).some(Boolean)
  const e = (k: keyof OrgIdentity) => (tried ? errors[k] : undefined)
  const today = source.live ? isoDay(new Date()) : SET_TODAY
  const licenceDays = f.mohExpires ? daysBetween(today, f.mohExpires) : Number.POSITIVE_INFINITY

  const save = async () => {
    setTried(true)
    if (invalid || busy) return
    setBusy(true)
    const res = await source.save(f, logoFile)
    setBusy(false)
    if (res.ok) {
      setFailed(false)
      setLogoFile(null)
      toast.success(t("toasts.saved"), { description: t("toasts.savedText") })
      return
    }
    if (res.kind === "logo_type") toast.error(t("general.errLogoType"), { retry: () => fileRef.current?.click() })
    else if (res.kind === "logo_small") toast.error(t("general.errLogoSmall"), { retry: () => fileRef.current?.click() })
    else {
      setFailed(true)
      toast.error(t(res.kind === "logo_failed" ? "general.errLogoUpload" : "general.errSave"), { retry: () => void save() })
    }
  }

  const upload = (file?: File) => {
    if (!file) return
    if (!/^image\/(png|svg\+xml)$/.test(file.type)) {
      toast.error(t("general.errLogoType"), { retry: () => fileRef.current?.click() })
      return
    }
    const reader = new FileReader()
    reader.onload = async () => {
      const url = String(reader.result)
      if (!(await bigEnough(file, url))) {
        toast.error(t("general.errLogoSmall"), { retry: () => fileRef.current?.click() })
        return
      }
      setF((o) => ({ ...o, logo: url }))
      setLogoFile(file)
      toast.info(t("general.logoChosen"), { description: t("general.logoPending") })
    }
    reader.readAsDataURL(file)
  }

  const actions = edit ? (
    <Button onClick={() => void save()} disabled={busy}>
      {t("general.save")}
    </Button>
  ) : undefined
  const initials = f.short.en
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase()

  return (
    <SettingsFrame section="general" actions={actions}>
      {((tried && invalid) || failed) && <Note tone="destructive" icon="danger">{t("invite.strip")}</Note>}
      <fieldset disabled={!edit} className="contents">
        <SetCard title={t("general.identity")} sub={t("general.identitySub")}>
          <div className="flex items-center gap-4">
            {f.logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={f.logo} alt="" className="size-16 shrink-0 rounded-xl border object-contain" />
            ) : (
              <span className="flex size-16 shrink-0 items-center justify-center rounded-xl bg-primary text-xl font-semibold text-primary-foreground">{initials}</span>
            )}
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-sm text-foreground">{t("general.logo")}</span>
              <span className="text-xs text-muted-foreground">{t("general.logoHint")}</span>
            </div>
            <input ref={fileRef} type="file" accept="image/png,image/svg+xml" className="hidden" onChange={(ev) => upload(ev.target.files?.[0])} />
            <Button variant="outline" onClick={() => fileRef.current?.click()}>
              <Icon name="export" size={20} />
              {t("general.upload")}
            </Button>
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2">
            <Field label={t(lang === "ar" ? "general.nameAr" : "general.nameEn")} required helper={t(lang === "ar" ? "general.nameArHint" : "general.nameEnHint")} error={e("name")}>
              <Input value={f.name[lang]} onChange={(ev) => set("name", { ...f.name, [lang]: ev.target.value })} />
            </Field>
            <Field label={t("general.short")} helper={`${t("general.shortHint")} · ${ta("thirdParty")}`} error={e("short")}>
              <Input value={f.short[lang]} onChange={(ev) => set("short", { ...f.short, [lang]: ev.target.value })} />
            </Field>
          </div>
        </SetCard>

        <SetCard title={t("general.legal")} sub={t("general.legalSub")}>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2">
            <Field label={t("general.cr")} required error={e("cr")}>
              <Input dir="ltr" inputMode="numeric" className="text-start" value={f.cr} onChange={(ev) => set("cr", ev.target.value.trim())} />
            </Field>
            <Field label={t("general.vat")} required error={e("vat")}>
              <Input dir="ltr" inputMode="numeric" className="text-start" value={f.vat} onChange={(ev) => set("vat", ev.target.value.trim())} />
            </Field>
            <Field label={t("general.moh")} required error={e("moh")}>
              <Input dir="ltr" className="text-start" value={f.moh} onChange={(ev) => set("moh", ev.target.value.trim().toUpperCase())} />
            </Field>
            <Field
              label={t("general.mohExpires")}
              error={e("mohExpires")}
              helper={licenceDays < 0 ? t("general.mohPast", { n: -licenceDays }) : licenceDays <= 90 ? t("general.mohSoon", { n: licenceDays }) : undefined}
            >
              {(c) => (
                <DatePicker
                  {...c}
                  value={f.mohExpires ? new Date(`${f.mohExpires}T12:00:00`) : undefined}
                  onChange={(d) => d && set("mohExpires", isoDay(d))}
                  placeholder={t("invite.pick")}
                />
              )}
            </Field>
            <Field label={t("general.cchi")} error={e("cchi")}>
              <Input dir="ltr" className="text-start" value={f.cchi} onChange={(ev) => set("cchi", ev.target.value.trim().toUpperCase())} />
            </Field>
            <Field label={t("general.nphies")} error={e("nphies")}>
              <Input dir="ltr" className="text-start" value={f.nphies} onChange={(ev) => set("nphies", ev.target.value.trim().toUpperCase())} />
            </Field>
          </div>
        </SetCard>

        <SetCard title={t("general.contact")}>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2">
            <Field label={t("general.phone")} error={e("phone")}>
              {(c) => <IconInput {...c} icon="call" inputMode="tel" value={f.phone} onChange={(v) => set("phone", v.replace(/[\s-]/g, ""))} />}
            </Field>
            <Field label={t("general.email")} required error={e("email")}>
              {(c) => <IconInput {...c} icon="sms" type="email" value={f.email} onChange={(v) => set("email", v.trim())} />}
            </Field>
            <Field label={t("general.website")} error={e("website")}>
              {(c) => <IconInput {...c} icon="global" value={f.website} onChange={(v) => set("website", v.trim())} />}
            </Field>
            <Field label={t("general.main")}>
              {(c) => (
                <Select value={f.mainBranch} onValueChange={(v) => set("mainBranch", v)}>
                  <SelectTrigger {...c} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {branches.map((b) => (
                      <SelectItem key={b.key} value={b.key}>
                        {x.b(b.name)} · {x.b(b.city)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
          </div>
        </SetCard>
      </fieldset>
    </SettingsFrame>
  )
}
