"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { ApiError, getMsgPartner, listPartnerThreads, openMessagePage, type ApiPartnerDetail, type ApiPartnerThread, type ApiPartnerThreadFilter } from "@/lib/api"
import { isModuleEnabled, isTabEnabled } from "@/lib/modules"
import { holdsPermission } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import { Link, useRouter } from "@/i18n/navigation"
import { ActionMenu } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState, SkeletonRow } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { usePageTitle } from "@/components/shell/page-title"
import { Button } from "@/components/ui/button"
import { claimsHref, insurerHref } from "@/modules/billing/href"
import { initialsOf, useLive } from "./chat-live"
import { MessagesInner } from "./frame"
import { composeHref, partnersHref, threadHref } from "./href"
import { LoadFailed } from "./inbox-live-parts"
import { KvRows, LogoTile, MiniChip, MsgCard, PersonAvatar, ThreadStatusBadge } from "./parts"
import { LiveAddContactDialog } from "./partners-live"

/*
 * Partner on the API (MSG-10): the page of partner-page.tsx with one read for the banner and the side cards and one for the first five
 * conversations. A conversation this person may not open comes from the API without its sender, its time and its patient details.
 */

type State = { attempt: number; partner: ApiPartnerDetail | null; why: "gone" | "failed" | null }

/** The number in the address. A link with a sample key opens "Partner not found". */
const idOf = (v: string | null) => (v && /^\d+$/.test(v) ? Number(v) : null)

export function LivePartnerPage() {
  const id = idOf(useSearchParams().get("id"))
  return <Loader key={id} id={id} />
}

function Loader({ id }: { id: number | null }) {
  const { t, personName } = useLive()
  const allowed = holdsPermission("messages.partner.read")
  const [attempt, setAttempt] = React.useState(0)
  const [state, setState] = React.useState<State>({ attempt: 0, partner: null, why: id === null ? "gone" : null })
  React.useEffect(() => {
    if (id === null || !allowed) return
    const stop = new AbortController()
    getMsgPartner(id, stop.signal)
      .then((r) => {
        if (!stop.signal.aborted) setState({ attempt, partner: r.data, why: null })
      })
      .catch((e: unknown) => {
        if (!stop.signal.aborted) setState({ attempt, partner: null, why: e instanceof ApiError && e.status === 404 ? "gone" : "failed" })
      })
    return () => stop.abort()
  }, [id, allowed, attempt])

  const { partner, why } = state
  usePageTitle({
    title: partner ? personName(partner) : t("titles.partner"),
    back: partnersHref(),
    crumbs: [
      { label: t("title"), href: "/messages" },
      { label: t("partners.title"), href: partnersHref() },
    ],
  })
  if (partner) return <Partner p={partner} change={(patch) => setState((s) => (s.partner ? { ...s, partner: { ...s.partner, ...patch } } : s))} />
  return (
    <MessagesInner tab="partners">
      {state.attempt !== attempt || !why ? (
        <PageSkeleton />
      ) : why === "failed" ? (
        <LoadFailed title={t("partnersLive.openFailed")} onRetry={() => setAttempt((n) => n + 1)} />
      ) : (
        <div className="rounded-xl border bg-card">
          <EmptyState
            icon="buildings"
            title={t("partner.notFound")}
            description={t("partner.notFoundText")}
            className="py-16"
            actions={
              <Button variant="outline" asChild>
                <Link href={partnersHref()}>{t("partner.back")}</Link>
              </Button>
            }
          />
        </div>
      )}
    </MessagesInner>
  )
}

function PageSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <div className="rounded-[14px] border bg-card p-4 md:px-6">
        <SkeletonRow cells={[56, 260]} />
      </div>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start xl:gap-6">
        <div className="rounded-[14px] border bg-card p-4">
          {Array.from({ length: 5 }, (_, i) => (
            <SkeletonRow key={i} cells={[36, 240, 80]} />
          ))}
        </div>
        <div className="rounded-[14px] border bg-card p-4">
          <SkeletonRow cells={[36, 180]} />
          <SkeletonRow cells={[36, 180]} />
        </div>
      </div>
    </div>
  )
}

/** Where "Insurer details" goes: Billing's page, when it is on and this person may open it. */
function insurerLink(p: ApiPartnerDetail) {
  const billing = p.linked?.kind === "agreement" ? p.linked.billing : null
  return billing && isModuleEnabled("billing") && isTabEnabled("billing", "insurers") && holdsPermission("billing.insurers.view") ? insurerHref(String(billing.insurer_id)) : undefined
}

function Partner({ p, change }: { p: ApiPartnerDetail; change: (patch: Partial<ApiPartnerDetail>) => void }) {
  const { t, personName } = useLive()
  const [dlg, setDlg] = React.useState(false)
  const canCompose = p.can_send && isTabEnabled("messages", "inbox")
  const canAdd = holdsPermission("messages.partner.contact_add")
  const insurer = insurerLink(p)
  const compose = composeHref({ partner: String(p.id) })
  return (
    <>
      <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
        <Button variant="ghost" size="icon" asChild>
          <Link href={partnersHref()} aria-label={t("actions.back")}>
            <Icon name="arrow-left" size={24} />
          </Link>
        </Button>
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{personName(p)}</h1>
        {(canCompose || canAdd || insurer) && (
          <ActionMenu
            title={personName(p)}
            trigger={
              <Button variant="ghost" size="icon" aria-label={t("actions.more")}>
                <Icon name="more" size={20} />
              </Button>
            }
            groups={[
              [
                canCompose && { key: "new", icon: "sms", label: t("actions.newMessage"), href: compose },
                canAdd && { key: "contact", icon: "user-add", label: t("actions.addContact"), onSelect: () => setDlg(true) },
                !!insurer && { key: "ins", icon: "buildings", label: t("actions.insurerDetails"), href: insurer },
              ],
            ]}
          />
        )}
      </div>
      <MessagesInner
        tab="partners"
        actions={
          (canAdd || canCompose) && (
            <>
              {canAdd && (
                <Button variant="outline" onClick={() => setDlg(true)}>
                  <Icon name="user-add" size={18} />
                  {t("actions.addContact")}
                </Button>
              )}
              {canCompose && (
                <Button asChild>
                  <Link href={compose}>
                    <Icon name="add" size={18} />
                    {t("actions.newMessage")}
                  </Link>
                </Button>
              )}
            </>
          )
        }
      >
        <Banner p={p} insurer={insurer} />
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start xl:gap-6">
          <Conversations p={p} />
          <div className="flex flex-col gap-4">
            <People p={p} canCompose={canCompose} onAdd={canAdd ? () => setDlg(true) : undefined} />
            <Linked p={p} />
            <WhoSees p={p} />
          </div>
        </div>
      </MessagesInner>
      {dlg && (
        <LiveAddContactDialog
          fixed={p}
          onOpenChange={setDlg}
          onAdded={(c) => {
            if (!p.contacts.some((x) => x.id === c.id)) change({ contacts: [...p.contacts, c], contacts_total: p.contacts_total + 1 })
          }}
        />
      )}
    </>
  )
}

function Banner({ p, insurer }: { p: ApiPartnerDetail; insurer?: string }) {
  const { t, l, personName, dates } = useLive()
  const type = t(`partnerType.${p.type}`)
  const domain = p.domains.length ? l(p.domains[0]) : null
  const billing = p.linked?.kind === "agreement" && isModuleEnabled("billing") ? p.linked.billing : null
  return (
    <section className="flex flex-col gap-4 rounded-[14px] border bg-card p-4 md:flex-row md:items-center md:px-6 md:py-5">
      <div className="flex min-w-0 flex-1 items-center gap-3.5">
        <LogoTile initials={p.initials} tone={p.tone} size={56} className="max-md:size-11!" />
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="text-xl font-semibold text-foreground md:text-2xl">{personName(p)}</h2>
          <p className="text-xs text-muted-foreground">{p.since_year && domain ? t("partner.since", { type, year: p.since_year, domain }) : [type, domain].filter(Boolean).join(" · ")}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {(billing?.status === "active" || billing?.status === "ending") && (
          <MiniChip icon="tick-circle" tone={billing.status === "ending" ? "warning" : "success"}>
            {billing.status === "ending" && billing.valid_to ? t("partner.agreementEnds", { date: dates.dayMonth(billing.valid_to) }) : t("partner.agreementActive")}
          </MiniChip>
        )}
        {!!billing?.owed?.overdue_claims && (
          <MiniChip icon="receipt-2" tone="warning">
            {t("partner.overdue", { n: billing.owed.overdue_claims })}
          </MiniChip>
        )}
        {p.open_count > 0 && (
          <MiniChip icon="messages-2" tone="primary">
            {t("partner.convs", { n: p.open_count })}
          </MiniChip>
        )}
      </div>
      {insurer && (
        <Button variant="outline" asChild className="max-md:hidden">
          <Link href={insurer}>{t("actions.insurerDetails")}</Link>
        </Button>
      )}
    </section>
  )
}

const FILTERS: ApiPartnerThreadFilter[] = ["all", "open", "preauth", "claims"]
type View = { filter: ApiPartnerThreadFilter; rows: ApiPartnerThread[]; next: string | null }

/** Every conversation with the partner across the mailboxes, five first and then twenty at a time. */
function Conversations({ p }: { p: ApiPartnerDetail }) {
  const { t, personName } = useLive()
  const [filter, setFilter] = React.useState<ApiPartnerThreadFilter>("all")
  const [round, setRound] = React.useState(0)
  const [view, setView] = React.useState<View | null>(null)
  const [failed, setFailed] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  const key = `${filter}|${round}`
  const now = React.useRef(filter)

  React.useEffect(() => {
    now.current = filter
    const stop = new AbortController()
    listPartnerThreads(p.id, { filter }, stop.signal)
      .then((r) => {
        if (stop.signal.aborted) return
        setView({ filter, rows: r.data, next: r.meta.next_cursor })
        setFailed(null)
      })
      .catch(() => {
        if (!stop.signal.aborted) setFailed(`${filter}|${round}`)
      })
    return () => stop.abort()
  }, [p.id, filter, round])

  const more = () => {
    if (!view?.next || busy) return
    setBusy(true)
    listPartnerThreads(p.id, { filter: view.filter, cursor: view.next })
      .then((r) => {
        if (now.current !== view.filter) return
        const have = new Set(view.rows.map((x) => x.id))
        const added = r.data.filter((x) => !have.has(x.id))
        setView({ ...view, rows: [...view.rows, ...added], next: r.meta.next_cursor })
        toast.info(t("toasts.moreLoaded", { n: added.length }), { description: t("toasts.moreLoadedText") })
      })
      .catch(() => toast.error(t("partnersLive.convFailed"), { description: t("inboxLive.failedText"), retry: more }))
      .finally(() => setBusy(false))
  }

  const broken = failed === key
  const loading = !broken && view?.filter !== filter
  return (
    <MsgCard title={t("partner.conversations")} sub={p.centre ? t("partnersLive.convSub", { centre: personName(p.centre), n: p.counts.all }) : t("partnersLive.convSubAll", { n: p.counts.all })}>
      <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0">
        <Segmented size="sm" className="w-max" value={filter} onValueChange={setFilter} options={FILTERS.map((k) => ({ value: k, label: t(`partner.f.${k}`, { n: p.counts[k] }) }))} />
      </div>
      {broken ? (
        <LoadFailed title={t("partnersLive.convFailed")} onRetry={() => setRound((n) => n + 1)} />
      ) : !view ? (
        <div aria-busy="true">
          {Array.from({ length: 5 }, (_, i) => (
            <SkeletonRow key={i} cells={[36, 240, 80]} />
          ))}
        </div>
      ) : (
        <div className={cn("flex flex-col gap-3 transition-opacity", loading && "opacity-60")} aria-busy={loading}>
          {view.rows.length === 0 && <p className="py-6 text-center text-xs text-muted-foreground">{t("partner.empty")}</p>}
          <ul className="flex flex-col">
            {view.rows.map((x) => (
              <Row key={x.id} x={x} />
            ))}
          </ul>
          {view.next && (
            <Button variant="outline" className="w-full" onClick={more} disabled={busy || loading}>
              {t("actions.showMore")}
            </Button>
          )}
        </div>
      )}
    </MsgCard>
  )
}

/** Pressing a locked row asks the API, which refuses and logs it, and says whom to ask. */
function Row({ x }: { x: ApiPartnerThread }) {
  const { t, l, pick, day, when, clockText } = useLive()
  const router = useRouter()
  const [busy, setBusy] = React.useState(false)
  const box = l(x.mailbox.short)
  const at = x.last && (day(x.last.at) === t("chat.today") ? t("time.today", { time: clockText(x.last.at) }).toLowerCase() : when(x.last.at))
  const press = () => {
    if (busy) return
    setBusy(true)
    openMessagePage(x.id)
      // The access was given since the list was read.
      .then(() => router.push(threadHref(String(x.id))))
      .catch((e: unknown) => {
        if (e instanceof ApiError && e.status === 403) toast.info(t("partner.lockedToast", { box }), { description: t("partner.lockedToastText") })
        else toast.error(t("inboxLive.openFailed"), { description: t("inboxLive.failedText"), retry: press })
      })
      .finally(() => setBusy(false))
  }
  const body = (
    <>
      <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-muted text-foreground">
        <Icon name="sms" size={18} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className={cn("truncate text-sm font-medium", x.open ? "text-foreground" : "text-muted-foreground")}>{x.subject === null ? t("partner.hidden") : pick(x.subject, x.subject)}</span>
        <span className="text-xs text-muted-foreground">
          {x.open && x.last && at ? t("partner.lastFrom", { who: x.last.you ? t("chat.you") : pick(x.last.name, x.last.name), when: at }) : t("partner.locked", { box })}
        </span>
        <span className="flex flex-wrap items-center gap-1.5 md:hidden">
          <MiniChip icon="direct-inbox">{box}</MiniChip>
          {x.status && <ThreadStatusBadge status={x.status} />}
        </span>
      </span>
      <span className="hidden w-36 shrink-0 md:block">
        <MiniChip icon="direct-inbox">{box}</MiniChip>
      </span>
      <span className="hidden w-32 shrink-0 md:block">{x.status && <ThreadStatusBadge status={x.status} />}</span>
      <Icon name={x.open ? "arrow-right-1" : "lock"} size={x.open ? 20 : 16} className={cn("shrink-0", x.open ? "text-foreground rtl:-scale-x-100" : "text-muted-foreground")} />
    </>
  )
  const cls = "flex w-full items-center gap-3 py-3 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
  return (
    <li className="border-b last:border-b-0">
      {x.open && isTabEnabled("messages", "inbox") ? (
        <Link href={threadHref(String(x.id))} className={cls}>
          {body}
        </Link>
      ) : x.open ? (
        <div className={cls}>{body}</div>
      ) : (
        <button type="button" className={cls} onClick={press}>
          {body}
        </button>
      )}
    </li>
  )
}

const firstWord = (name: string) => name.split(" ")[0]

function People({ p, canCompose, onAdd }: { p: ApiPartnerDetail; canCompose: boolean; onAdd?: () => void }) {
  const { t, l, pick, personName } = useLive()
  return (
    <MsgCard
      title={t("partner.people", { name: firstWord(personName(p)) })}
      sub={p.contacts_total ? t("partner.contactsN", { n: p.contacts_total }) : t("partner.noContacts")}
      action={
        onAdd && (
          <Button variant="outline" onClick={onAdd}>
            <Icon name="user-add" size={18} />
            {t("actions.add")}
          </Button>
        )
      }
    >
      {p.contacts.length > 0 && (
        <ul className="flex flex-col gap-3">
          {p.contacts.map((c) => (
            <li key={c.id} className="flex items-center gap-2.5">
              <PersonAvatar initials={initialsOf(personName(c))} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-sm text-foreground">{personName(c)}</span>
                {(c.role_en || c.role_ar) && <span className="text-xs text-muted-foreground">{pick(c.role_en, c.role_ar)}</span>}
                <span className="truncate text-xs text-muted-foreground">{l(c.email)}</span>
              </span>
              {canCompose && (
                <Button variant="ghost" size="icon" asChild>
                  <Link href={composeHref({ to: c.email })} aria-label={t("partner.message", { name: personName(c) })}>
                    <Icon name="sms" size={20} />
                  </Link>
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </MsgCard>
  )
}

/** The agreement and the money owed come from Billing, for the roles that may read them; the others show the partner's own line. */
function Linked({ p }: { p: ApiPartnerDetail }) {
  const { t, l, pick, dates } = useLive()
  const tc = useTranslations("common")
  const x = p.linked
  const billing = x?.kind === "agreement" && isModuleEnabled("billing") ? x.billing : null
  const none = t("partner.noAgreement")
  const agreement = !x ? none : x.kind === "text" ? pick(x.en, x.ar) : !x.no ? none : billing?.valid_to ? t("partner.agreementVal", { no: l(x.no), date: dates.short(billing.valid_to) }) : l(x.no)
  const rows: [React.ReactNode, React.ReactNode, ("warning" | "success")?][] = [[t("partner.agreement"), agreement]]
  if (billing) {
    const { owed } = billing
    rows.push(
      owed
        ? [t("partner.openClaims"), t("partner.openClaimsVal", { amount: owed.amount.toLocaleString("en-US"), n: owed.overdue_claims }), owed.overdue_claims ? "warning" : undefined]
        : [t("partner.openClaims"), <NoValue key="owed" label={tc("availability.thirdParty")} />],
      [t("partner.preauths"), <NoValue key="preauths" label={tc("availability.notAvailable")} />]
    )
  }
  return (
    <MsgCard title={t("partner.linked")}>
      <KvRows rows={rows} />
      {billing && isTabEnabled("billing", "claims") && holdsPermission("billing.claims.view") && (
        <Button variant="outline" className="w-full" asChild>
          <Link href={claimsHref({ q: p.name_en })}>{t("actions.openClaims")}</Link>
        </Button>
      )}
    </MsgCard>
  )
}

/** A figure with no source yet, and why. */
const NoValue = ({ label }: { label: string }) => <span className="text-xs text-muted-foreground">{label}</span>

function WhoSees({ p }: { p: ApiPartnerDetail }) {
  const { t, l, personName, locale } = useLive()
  const { mailboxes, teams } = p.who
  return (
    <MsgCard title={t("partner.who", { name: firstWord(personName(p)) })}>
      <KvRows
        rows={[
          [t("partner.mailboxes"), mailboxes.length ? mailboxes.map((m) => l(m)).join(" · ") : t("partner.nothing")],
          [t("partner.teams"), teams.length ? teams.map((x) => personName(x)).join(locale === "ar" ? "، " : ", ") : t("partner.nothing")],
        ]}
      />
    </MsgCard>
  )
}
