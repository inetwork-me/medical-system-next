"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useTranslations } from "next-intl"

import { getLoyalty, listSaleOffers, type ApiLoyalty, type ApiSaleOffer, type ApiSaleOffers } from "@/lib/api"
import { holdsPermission } from "@/lib/permissions"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { riyadhToday } from "@/modules/appointments/new/booking-day"
import { SalesFrameLive, useSalesLive } from "./live"
import { Bar, Card, IconTile, MiniStat, Note, OfferBadge, StatGrid, ltr, num } from "./parts"

/** The dialogs, loaded when they are opened. */
const OfferLive = dynamic(() => import("./offer-dialogs-live").then((m) => m.OfferLive), { ssr: false })
const LoyaltyLive = dynamic(() => import("./offer-dialogs-live").then((m) => m.LoyaltyLive), { ssr: false })

/** The offers, a page more at a time. */
function useOfferList() {
  const [list, setList] = React.useState<ApiSaleOffers | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [more, setMore] = React.useState(false)
  const [tick, setTick] = React.useState(0)
  React.useEffect(() => {
    const c = new AbortController()
    listSaleOffers(1, c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setList(res)
        setFailed(false)
      },
      () => {
        if (!c.signal.aborted) setFailed(true)
      }
    )
    return () => c.abort()
  }, [tick])
  const showMore = async (onFail: () => void) => {
    if (!list || more) return
    setMore(true)
    try {
      const res = await listSaleOffers(list.meta.page + 1)
      setList((now) => {
        if (now !== list) return now
        const seen = new Set(now.data.map((o) => o.id))
        return { data: [...now.data, ...res.data.filter((o) => !seen.has(o.id))], meta: res.meta }
      })
    } catch {
      onFail()
    } finally {
      setMore(false)
    }
  }
  return { list, failed, more, showMore, reload: () => setTick((n) => n + 1) }
}

function useLoyaltyRead() {
  const [data, setData] = React.useState<ApiLoyalty | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [tick, setTick] = React.useState(0)
  React.useEffect(() => {
    const c = new AbortController()
    getLoyalty(c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setData(res.data)
        setFailed(false)
      },
      () => {
        if (!c.signal.aborted) setFailed(true)
      }
    )
    return () => c.abort()
  }, [tick])
  return { data, failed, set: setData, reload: () => setTick((n) => n + 1) }
}

/** Sales · Offers and loyalty on the API: the offers of the hospital group, running first | Noor points with the rules and the tiers. */
export function SalesOffersLive() {
  const t = useTranslations("sales.offers")
  const ta = useTranslations("sales.actions")
  const tv = useTranslations("sales.counter.live")
  const tier = useTranslations("sales.tier")
  const later = useTranslations("common.availability")("notAvailable")
  const offers = useOfferList()
  const loyalty = useLoyaltyRead()
  const [dlg, setDlg] = React.useState<"offer" | "loyalty" | null>(null)
  const close = (o: boolean) => !o && setDlg(null)
  const l = loyalty.data
  const perk = (p: ApiLoyalty["tiers"][number]) => (p.from === 0 ? t("fromPoints", { n: 0 }) : `${t("perYear", { n: num(p.from) })} · ${p.id === "gold" ? t("double") : `${t("delivery")} (${later})`}`)
  const moreFailed = () => toast.error(t("live.failed"), { description: tv("retryText"), retry: showMore })
  const showMore = () => void offers.showMore(moreFailed)
  return (
    <SalesFrameLive
      actions={
        holdsPermission("sales.offers.create") && (
          <Button onClick={() => setDlg("offer")}>
            <Icon name="add" size={18} />
            {ta("newOffer")}
          </Button>
        )
      }
    >
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6">
        <Card title={t("title")} description={t("sub")}>
          {offers.failed ? (
            <Failed text={t("live.failed")} onRetry={offers.reload} />
          ) : !offers.list ? (
            <div aria-hidden className="flex flex-col">
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i} className="flex items-center gap-3 border-b py-3 first:pt-0 last:border-b-0">
                  <Skeleton className="size-9 shrink-0 rounded-lg" />
                  <div className="flex flex-1 flex-col gap-1.5">
                    <Skeleton className="h-4 w-44" />
                    <Skeleton className="h-3 w-64 max-w-full" />
                  </div>
                  <Skeleton className="h-5 w-20" />
                </div>
              ))}
            </div>
          ) : offers.list.data.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">{t("empty")}</p>
          ) : (
            <>
              <ul className="flex flex-col">
                {offers.list.data.map((o) => (
                  <OfferRow key={o.id} o={o} />
                ))}
              </ul>
              <div className="flex flex-col items-center gap-3">
                <p className="text-xs text-muted-foreground">{tv("showing", { n: num(offers.list.data.length), total: num(offers.list.meta.total) })}</p>
                {offers.list.meta.page < offers.list.meta.last_page && (
                  <Button variant="outline" size="sm" loading={offers.more} onClick={showMore}>
                    {ta("showMore")}
                  </Button>
                )}
              </div>
            </>
          )}
        </Card>
        <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
          <Card
            title={t("loyalty")}
            description={l ? t("loyaltySub", { earn: l.rules.earn, burn: num(l.rules.burn) }) : undefined}
            action={
              holdsPermission("sales.loyalty.edit") && (
                <Button variant="outline" size="sm" disabled={!l} onClick={() => setDlg("loyalty")}>
                  {ta("edit")}
                </Button>
              )
            }
          >
            {l ? (
              <>
                <StatGrid>
                  <MiniStat label={t("members")} value={num(l.members)} />
                  <MiniStat label={t("pointsUsed")} value={l.used_this_month >= 1_000_000 ? t("million", { n: (l.used_this_month / 1_000_000).toFixed(1) }) : num(l.used_this_month)} caption={t("thisMonth")} />
                </StatGrid>
                <ul className="flex flex-col gap-4">
                  {l.tiers.map((p) => (
                    <li key={p.id} className="flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-3 text-sm">
                        <span className="text-foreground">{tier(p.id)}</span>
                        <span dir="ltr" className="tabular-nums text-foreground">
                          {p.share}%
                        </span>
                      </div>
                      <Bar value={p.share / 100} label={tier(p.id)} />
                      <span className="text-xs text-muted-foreground">{perk(p)}</span>
                    </li>
                  ))}
                </ul>
              </>
            ) : loyalty.failed ? (
              <Failed text={t("live.loyaltyFailed")} onRetry={loyalty.reload} />
            ) : (
              <div aria-hidden className="flex flex-col gap-4">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            )}
          </Card>
          <Note>{t("never")}</Note>
        </div>
      </div>
      {dlg === "offer" && (
        <OfferLive
          onSaved={() => {
            setDlg(null)
            offers.reload()
          }}
          onOpenChange={close}
        />
      )}
      {dlg === "loyalty" && l && (
        <LoyaltyLive
          loyalty={l}
          onSaved={(next) => {
            loyalty.set(next)
            setDlg(null)
          }}
          onOpenChange={close}
        />
      )}
    </SalesFrameLive>
  )
}

/** One offer: its name, what it covers and until when, how often it was used and its status. */
function OfferRow({ o }: { o: ApiSaleOffer }) {
  const t = useTranslations("sales.offers")
  const tc = useTranslations("sales.category")
  const later = useTranslations("common.availability")("notAvailable")
  const { named, dates } = useSalesLive()
  const date = (iso: string) => (dates.year(iso) === dates.year(riyadhToday()) ? dates.dayMonth(iso) : `${dates.dayMonth(iso)} ${dates.year(iso)}`)
  const when = o.state === "scheduled" ? t("startsOn", { date: date(o.starts_on) }) : !o.ends_on ? t("noEnd") : t(o.state === "ended" ? "endedOn" : "till", { date: date(o.ends_on) })
  const detail = [
    ...(o.type === "coupon" ? [t("couponDetail", { code: ltr(o.code ?? ""), pct: ltr(`${o.percent}%`) })] : []),
    tc(o.category),
    t("allBranches"),
    o.channels === "online" ? `${t("channelText.online")} (${later})` : t(`channelText.${o.channels}`),
    when,
  ].join(" · ")
  return (
    <li className="flex flex-wrap items-center gap-3 border-b py-3 first:pt-0 last:border-b-0 md:flex-nowrap">
      <IconTile icon="ticket-discount" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm break-words text-foreground">{named(o)}</span>
        <span className="text-xs text-muted-foreground">{detail}</span>
      </div>
      <div className="flex items-center gap-3 max-md:w-full max-md:ps-12">
        <span className="text-xs text-muted-foreground tabular-nums">{o.used === null ? t("usedNone") : t("used", { n: num(o.used) })}</span>
        <OfferBadge state={o.state} />
      </div>
    </li>
  )
}

function Failed({ text, onRetry }: { text: string; onRetry: () => void }) {
  const t = useTranslations("sales.counter.live")
  return (
    <EmptyState
      icon="danger"
      title={text}
      description={t("retryText")}
      className="py-10"
      actions={
        <Button variant="outline" onClick={onRetry}>
          {t("retry")}
        </Button>
      }
    />
  )
}
