"use client"

import * as React from "react"

import {
  ApiError,
  addPartnerContact,
  checkPartnerContact,
  listMsgPartnerOptions,
  listMsgPartners,
  type ApiPartnerContact,
  type ApiPartnerFilter,
  type ApiPartnerOption,
  type ApiPartnerPage,
  type ApiPartnerRow,
  type ApiPartnerTopic,
} from "@/lib/api"
import { holdsPermission } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { SkeletonRow } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { useLive } from "./chat-live"
import { MessagesFrame } from "./frame"
import { partnerHref } from "./href"
import { LoadFailed } from "./inbox-live-parts"
import { newKey } from "./mail-files"
import { CountPill, LogoTile, MsgCard, Note, PartnerTypeChip } from "./parts"

/*
 * Messages > Partners on the API (MSG-09): the same screen as partners.tsx, reading and writing through /api/messages/partners. The page
 * opens with six partners; Show more reads the rest, fifty at a time. Each partner opens its own page (MSG-10).
 */

const SEARCH_WAIT_MS = 120
const CHECK_WAIT_MS = 300
const FIRST = 6

export function LivePartnersTab() {
  const { t } = useLive()
  const [open, setOpen] = React.useState(false)
  // A new contact may be found by the search and may be the main contact: read the list again.
  const [version, setVersion] = React.useState(0)
  const add = holdsPermission("messages.partner.contact_add") ? (
    <Button onClick={() => setOpen(true)}>
      <Icon name="user-add" size={18} />
      {t("actions.addContact")}
    </Button>
  ) : undefined
  return (
    <MessagesFrame tab="partners" actions={add}>
      <LivePartnersBody version={version} />
      {open && <LiveAddContactDialog onOpenChange={setOpen} onAdded={() => setVersion((v) => v + 1)} />}
    </MessagesFrame>
  )
}

type View = { key: string; page: number; rows: ApiPartnerRow[]; total: number; hasMore: boolean }

function LivePartnersBody({ version }: { version: number }) {
  const { t, dates } = useLive()
  const [q, setQ] = React.useState("")
  const [words, setWords] = React.useState("")
  const [filter, setFilter] = React.useState<ApiPartnerFilter>("all")
  const [view, setView] = React.useState<View | null>(null)
  const [meta, setMeta] = React.useState<ApiPartnerPage["meta"] | null>(null)
  const [failed, setFailed] = React.useState<string | null>(null)
  const [retry, setRetry] = React.useState(0)
  // The first Show more also shows the Government filter, as drawn.
  const [all, setAll] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const key = `${filter}|${words}|${version}|${retry}`
  const latest = React.useRef(key)

  React.useEffect(() => {
    latest.current = key
  }, [key])

  React.useEffect(() => {
    const id = setTimeout(() => setWords(q.trim()), SEARCH_WAIT_MS)
    return () => clearTimeout(id)
  }, [q])

  React.useEffect(() => {
    const ctl = new AbortController()
    listMsgPartners({ type: filter, q: words, page: 1 }, ctl.signal)
      .then((r) => {
        setView({ key, page: 1, rows: r.data, total: r.meta.total, hasMore: r.meta.has_more })
        setMeta(r.meta)
      })
      .catch((e: unknown) => {
        if (!ctl.signal.aborted && !(e instanceof ApiError && e.status === 401)) setFailed(key)
      })
    return () => ctl.abort()
  }, [filter, words, key])

  const more = async () => {
    if (!view || busy) return
    setBusy(true)
    try {
      const r = await listMsgPartners({ type: filter, q: words, page: view.page + 1 })
      if (latest.current !== view.key) return
      const have = new Set(view.rows.map((x) => x.id))
      const rows = r.data.filter((x) => !have.has(x.id))
      setView({ key: view.key, page: view.page + 1, rows: [...view.rows, ...rows], total: r.meta.total, hasMore: r.meta.has_more })
      setMeta(r.meta)
      setAll(true)
      toast.info(t("toasts.moreLoaded", { n: rows.length }), { description: t("toasts.moreLoadedText") })
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return
      toast.error(t("partnersLive.moreFailed"), { description: t("inboxLive.failedText"), retry: () => void more() })
    } finally {
      setBusy(false)
    }
  }

  const c = meta?.counts
  const s = meta?.tiles
  const tiles = [
    { label: t("partners.tPartners"), value: c?.all, sub: t("partners.tInsurers", { n: c?.insurer ?? 0 }) },
    { label: t("partners.tOpen"), value: s?.open, sub: t("partners.tMine", { n: s?.mine ?? 0 }) },
    { label: t("partners.tWaiting"), value: s?.waiting, sub: s?.oldest_days == null ? null : t("partners.tOldest", { n: s.oldest_days }), warn: true },
    { label: t("partners.tRenewing"), value: s?.renewing, sub: s?.renew_before ? t("partners.tBefore", { date: dates.dayMonth(s.renew_before) }) : null },
  ]
  const filters: ApiPartnerFilter[] = all ? ["all", "insurer", "hospital", "lab", "supplier", "government"] : ["all", "insurer", "hospital", "lab", "supplier"]
  const broken = failed === key
  const loading = !broken && view?.key !== key
  // The old rows stay, dimmed, while a new search or filter is read; skeletons only when there is nothing to show yet.
  const rows = broken ? [] : (view?.rows ?? [])
  const left = view ? view.total - view.rows.length : 0

  return (
    <MsgCard title={t("partners.title")} sub={t("partners.sub")}>
      {!(broken && !meta) && (
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-busy={!meta}>
          {tiles.map((x) => (
            <div key={x.label} className="flex flex-col gap-1 rounded-[10px] bg-muted p-3">
              <span className="text-xs text-muted-foreground">{x.label}</span>
              {meta ? (
                <>
                  <span className="text-lg font-semibold text-foreground tabular-nums">{x.value}</span>
                  <span className={cn("min-h-4 text-xs", x.warn ? "text-warning-soft-foreground" : "text-muted-foreground")}>{x.sub}</span>
                </>
              ) : (
                <>
                  <Skeleton className="my-1 h-5 w-10 rounded-full" />
                  <Skeleton className="my-0.5 h-3 w-24 rounded-full" />
                </>
              )}
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="relative xl:w-72">
          <Icon name="search-normal-1" size={18} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input type="search" value={q} maxLength={60} onChange={(e) => setQ(e.target.value)} placeholder={t("partners.search")} aria-label={t("partners.search")} className="ps-9" />
        </div>
        <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] xl:mx-0 xl:px-0">
          <Segmented size="sm" className="w-max min-w-full" value={filter} onValueChange={setFilter} options={filters.map((k) => ({ value: k, label: t(`partners.f.${k}`, { n: c?.[k] ?? 0 }) }))} />
        </div>
      </div>
      {broken && <LoadFailed title={t("partnersLive.loadFailed")} onRetry={() => setRetry((n) => n + 1)} />}
      {!view && !broken && (
        <div className="overflow-hidden rounded-[10px] border" aria-busy>
          {Array.from({ length: FIRST }, (_, i) => (
            <SkeletonRow key={i} />
          ))}
        </div>
      )}
      {view && !broken && !loading && rows.length === 0 && <p className="py-6 text-center text-xs text-muted-foreground">{t("partners.empty")}</p>}
      {rows.length > 0 && (
        <div className={cn("transition-opacity", loading && "opacity-60")} aria-busy={loading}>
          <PartnerTable rows={rows} />
          <PartnerList rows={rows} />
        </div>
      )}
      {!loading && !broken && view?.hasMore && !words && filter === "all" && (
        <div className="flex items-center justify-between gap-3">
          <span className="hidden text-xs text-muted-foreground xl:inline">{t("partners.showing", { n: view.rows.length, total: view.total })}</span>
          <Button variant="outline" onClick={() => void more()} disabled={busy} className="max-xl:w-full">
            <span className="xl:hidden">{t("partners.showMoreN", { n: left })}</span>
            <span className="hidden xl:inline">{t("partners.showMore")}</span>
          </Button>
        </div>
      )}
    </MsgCard>
  )
}

/** The texts of a row: the main contact with what they handle, the agreement or link, and the last message ("Today 10:42", "22 Nov"). */
function useRowText() {
  const { t, l, pick, personName, day, when, clockText } = useLive()
  return {
    contact: (r: ApiPartnerRow) => {
      if (!r.main_contact) return "–"
      const name = personName(r.main_contact)
      return r.main_contact.topic ? t("partnersLive.contactOf", { name, topic: t(`contact.${r.main_contact.topic}`).toLowerCase() }) : name
    },
    linked: (r: ApiPartnerRow) => {
      if (!r.linked) return "–"
      if (r.linked.kind === "text") return pick(r.linked.en, r.linked.ar)
      return r.linked.no ? t("partnersLive.agreement", { no: l(r.linked.no) }) : t("partnersLive.noAgreement")
    },
    last: (r: ApiPartnerRow) => {
      if (!r.last_at) return "–"
      return day(r.last_at) === t("chat.today") ? t("time.today", { time: clockText(r.last_at) }) : when(r.last_at)
    },
  }
}

function PartnerTable({ rows }: { rows: ApiPartnerRow[] }) {
  const { t, l, personName } = useLive()
  const text = useRowText()
  return (
    <div className="hidden overflow-hidden rounded-[10px] border xl:block">
      <table className="w-full text-sm">
        <thead className="bg-muted text-xs text-muted-foreground">
          <tr>
            <th className="px-4 py-3 text-start font-normal">{t("partners.colPartner")}</th>
            <th className="w-28 px-2 py-3 text-start font-normal">{t("partners.colType")}</th>
            <th className="w-52 px-2 py-3 text-start font-normal">{t("partners.colContact")}</th>
            <th className="w-48 px-2 py-3 text-start font-normal">{t("partners.colLinked")}</th>
            <th className="w-32 px-2 py-3 text-start font-normal">{t("partners.colLast")}</th>
            <th className="w-32 px-4 py-3">
              <span className="sr-only">{t("partners.open")}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.id} className="border-t">
              <td className="px-4 py-2.5">
                <Link href={partnerHref(String(p.id))} className="flex items-center gap-2.5 rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                  <LogoTile initials={p.initials} tone={p.tone} size={36} />
                  <span className="flex min-w-0 flex-col">
                    <span className="text-foreground">{personName(p)}</span>
                    {p.domain && <span className="text-xs text-muted-foreground">{l(p.domain)}</span>}
                  </span>
                </Link>
              </td>
              <td className="px-2 py-2.5">
                <PartnerTypeChip type={p.type} />
              </td>
              <td className="px-2 py-2.5 text-foreground">{text.contact(p)}</td>
              <td className="px-2 py-2.5 text-muted-foreground">{text.linked(p)}</td>
              <td className="px-2 py-2.5">
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  {text.last(p)}
                  <CountPill n={p.open_count} />
                </span>
              </td>
              <td className="px-4 py-2.5 text-end">
                <Button variant="outline" size="sm" asChild>
                  <Link href={partnerHref(String(p.id))}>{t("partners.open")}</Link>
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function PartnerList({ rows }: { rows: ApiPartnerRow[] }) {
  const { t, personName } = useLive()
  const text = useRowText()
  return (
    <ul className="flex flex-col xl:hidden">
      {rows.map((p) => (
        <li key={p.id} className="border-b last:border-b-0">
          <Link href={partnerHref(String(p.id))} className="flex items-center gap-3 py-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
            <LogoTile initials={p.initials} tone={p.tone} size={36} />
            <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
              <span className="text-sm font-medium text-foreground">{personName(p)}</span>
              <span className="text-xs text-muted-foreground">{t("partners.line", { type: t(`partnerType.${p.type}`), when: text.last(p) })}</span>
              {p.open_count > 0 && (
                <span className="inline-flex h-5 items-center gap-1.5 rounded-sm bg-info-soft px-2 text-xs font-medium text-info-soft-foreground">
                  <span className="size-1.5 rounded-full bg-info" />
                  {t("partners.openN", { n: p.open_count })}
                </span>
              )}
            </span>
            <Icon name="arrow-right-1" size={20} className="shrink-0 text-foreground rtl:-scale-x-100" />
          </Link>
        </li>
      ))}
    </ul>
  )
}

/* ------------------------------------------------------------------ Add contact */

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Overlay · Add a contact, on the API. One key goes with the dialog, so a second try after a lost answer adds nothing twice. On a partner's own page the partner is `fixed`. */
export function LiveAddContactDialog({ fixed, onOpenChange, onAdded }: { fixed?: ApiPartnerOption; onOpenChange: (open: boolean) => void; onAdded: (contact: ApiPartnerContact) => void }) {
  const { t, l, personName } = useLive()
  const [options, setOptions] = React.useState<ApiPartnerOption[] | null>(fixed ? [fixed] : null)
  const [optionsFailed, setOptionsFailed] = React.useState(false)
  const [round, setRound] = React.useState(0)
  const [requestKey] = React.useState(newKey)
  const [partner, setPartner] = React.useState(fixed ? String(fixed.id) : "")
  const pickPartner = !fixed
  const [name, setName] = React.useState("")
  const [role, setRole] = React.useState("")
  const [email, setEmail] = React.useState("")
  const [mobile, setMobile] = React.useState("")
  const [topic, setTopic] = React.useState<ApiPartnerTopic>("claims")
  const [suggest, setSuggest] = React.useState(true)
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [taken, setTaken] = React.useState<string | null>(null)
  const p = options?.find((x) => String(x.id) === partner)
  const partnerId = p?.id
  const mail = email.trim().toLowerCase()
  const valid = EMAIL.test(mail) && mail.length <= 190

  React.useEffect(() => {
    if (!pickPartner) return
    const ctl = new AbortController()
    listMsgPartnerOptions(ctl.signal)
      .then((r) => {
        setOptions(r.data)
        setOptionsFailed(false)
      })
      .catch((e: unknown) => {
        if (!ctl.signal.aborted && !(e instanceof ApiError && e.status === 401)) setOptionsFailed(true)
      })
    return () => ctl.abort()
  }, [round, pickPartner])

  // Say early that the address is a contact already; the server checks it again on save.
  React.useEffect(() => {
    if (!valid || partnerId === undefined) return
    const ctl = new AbortController()
    const id = setTimeout(() => {
      checkPartnerContact(partnerId, mail, ctl.signal)
        .then((r) => setTaken(r.data.taken ? mail : null))
        .catch(() => undefined)
    }, CHECK_WAIT_MS)
    return () => {
      clearTimeout(id)
      ctl.abort()
    }
  }, [mail, valid, partnerId])

  const isTaken = taken !== null && taken === mail
  const errors = {
    partner: !p ? t("contact.errPartner") : undefined,
    name: !name.trim() ? t("contact.errName") : undefined,
    email: !mail ? t("contact.errEmail") : !valid ? t("contact.errEmailFormat") : isTaken ? t("contact.errTaken", { email: mail }) : undefined,
    mobile: mobile.trim() && !/^05\d{8}$/.test(mobile.replace(/\s+/g, "")) ? t("contact.errMobile") : undefined,
  }
  const invalid = Object.values(errors).some(Boolean)
  const otherDomain = p && p.domains.length > 0 && valid && !p.domains.includes(mail.split("@")[1])

  const save = async () => {
    setTried(true)
    if (invalid || !p || busy) return
    setBusy(true)
    try {
      const { data } = await addPartnerContact(p.id, { name: name.trim(), role: role.trim() || undefined, email: mail, mobile: mobile.replace(/\s+/g, "") || undefined, topic, suggest, request_key: requestKey })
      toast.success(t("toasts.contactAdded"), { description: t("toasts.contactAddedText", { name: name.trim(), topic: t(`contact.${topic}`).toLowerCase() }) })
      onAdded(data)
      onOpenChange(false)
    } catch (e) {
      setBusy(false)
      if (e instanceof ApiError && e.status === 401) return
      if (e instanceof ApiError && e.status === 422 && e.fieldErrors?.email?.[0] === "taken") {
        setTaken(mail)
        return
      }
      toast.error(t("partnersLive.addFailed"), { description: t("toasts.failedText"), retry: () => void save() })
    }
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("contact.title")}
      description={p ? personName(p) : undefined}
      icon="user-add"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
          {t("actions.cancel")}
        </Button>
      }
      primary={
        <Button onClick={() => void save()} disabled={busy || !options}>
          {t("actions.add")}
        </Button>
      }
    >
      {tried && invalid && <Note tone="destructive">{t("contact.strip")}</Note>}
      {optionsFailed && !options && <LoadFailed title={t("partnersLive.loadFailed")} onRetry={() => setRound((n) => n + 1)} />}
      {pickPartner && (
        <Field label={t("contact.partner")} required error={tried ? errors.partner : undefined}>
          {(c) => (
            <Select value={partner} onValueChange={setPartner} disabled={!options}>
              <SelectTrigger {...c} className="w-full">
                <SelectValue placeholder={t("contact.pickPartner")} />
              </SelectTrigger>
              <SelectContent>
                {(options ?? []).map((x) => (
                  <SelectItem key={x.id} value={String(x.id)}>
                    {personName(x)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("contact.name")} required error={tried ? errors.name : undefined}>
          <Input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={t("contact.role")}>
          <Input value={role} maxLength={80} onChange={(e) => setRole(e.target.value)} />
        </Field>
        <Field label={t("contact.email")} required error={tried || isTaken ? errors.email : undefined} helper={otherDomain ? t("contact.otherDomain", { domain: l(p.domains[0]) }) : undefined}>
          <div className="relative">
            <Icon name="sms" size={18} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input dir="ltr" type="email" value={email} maxLength={190} onChange={(e) => setEmail(e.target.value)} className="ps-9" />
          </div>
        </Field>
        <Field label={t("contact.mobile")} error={tried ? errors.mobile : undefined}>
          <div className="relative">
            <Icon name="call" size={18} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input dir="ltr" inputMode="tel" value={mobile} onChange={(e) => setMobile(e.target.value)} placeholder="05XXXXXXXX" className="ps-9" />
          </div>
        </Field>
      </div>
      <Field label={t("contact.handles")}>
        {(c) => (
          <Segmented
            {...c}
            value={topic}
            onValueChange={setTopic}
            options={[
              { value: "preauth", label: t("contact.preauth") },
              { value: "claims", label: t("contact.claims") },
              { value: "contracts", label: t("contact.contracts") },
            ]}
          />
        )}
      </Field>
      <div className="flex items-start gap-2">
        <Checkbox id="contact-suggest" checked={suggest} onCheckedChange={(v) => setSuggest(v === true)} className="mt-0.5" />
        <label htmlFor="contact-suggest" className="cursor-pointer text-sm text-foreground">
          {t("contact.suggest", { name: p ? personName(p) : "…" })}
        </label>
      </div>
    </ResponsiveDialog>
  )
}
