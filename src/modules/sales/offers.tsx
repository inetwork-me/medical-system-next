"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { Icon } from "@/components/ds/icon"
import { Button } from "@/components/ui/button"
import { LOYALTY } from "./data"
import { useLoyalty, useOffers } from "./store"
import { LoyaltyDialog, OfferDialog } from "./dialogs"
import { SalesFrame, salesCan } from "./frame"
import { Bar, Card, IconTile, MiniStat, StatGrid, Note, OfferBadge, num, useSalesText } from "./parts"

/** Offers and loyalty: offers and coupons (never on prescription medicines) | Noor points (earn / burn, tiers). */
export function OffersTab() {
  const t = useTranslations("sales.offers")
  const ta = useTranslations("sales.actions")
  const tier = useTranslations("sales.tier")
  const { b } = useSalesText()
  const offers = useOffers()
  const l = useLoyalty()
  const [dlg, setDlg] = React.useState<"offer" | "loyalty" | null>(null)
  const close = (o: boolean) => !o && setDlg(null)
  const perk = (p: (typeof LOYALTY.tiers)[number]) =>
    p.from === 0 ? t("fromPoints", { n: 0 }) : `${t("perYear", { n: num(p.from) })} · ${p.perk === "double" ? t("double") : t("delivery")}`
  return (
    <SalesFrame
      actions={
        salesCan("create") && (
          <Button data-flow="sl-new-offer" onClick={() => setDlg("offer")}>
            <Icon name="add" size={18} />
            {ta("newOffer")}
          </Button>
        )
      }
    >
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6">
        <Card flow="sl-offers" title={t("title")} description={t("sub")}>
          <ul className="flex flex-col">
            {offers.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-3 border-b py-3 first:pt-0 last:border-b-0 md:flex-nowrap">
                <IconTile icon="ticket-discount" />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-sm text-foreground">{b(o.name)}</span>
                  <span className="text-xs text-muted-foreground">{b(o.detail)}</span>
                </div>
                <div className="flex items-center gap-3 max-md:w-full max-md:ps-12">
                  <span className="text-xs text-muted-foreground tabular-nums">{o.used === null ? t("usedNone") : t("used", { n: num(o.used) })}</span>
                  <OfferBadge state={o.state} />
                </div>
              </li>
            ))}
          </ul>
        </Card>
        <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
          <Card
            flow="sl-loyalty"
            title={t("loyalty")}
            description={t("loyaltySub", { earn: l.earnPerSar, burn: l.pointsPerSar })}
            action={
              salesCan("edit") && (
                <Button data-flow="sl-loyalty-edit" variant="outline" size="sm" onClick={() => setDlg("loyalty")}>
                  {ta("edit")}
                </Button>
              )
            }
          >
            <StatGrid>
              <MiniStat label={t("members")} value={num(LOYALTY.members)} />
              <MiniStat label={t("pointsUsed")} value={t("million", { n: (LOYALTY.usedThisMonth / 1_000_000).toFixed(1) })} caption={t("thisMonth")} />
            </StatGrid>
            <ul className="flex flex-col gap-4">
              {LOYALTY.tiers.map((p) => (
                <li key={p.id} className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="text-foreground">{tier(p.id)}</span>
                    <span className="tabular-nums text-foreground">{p.share}%</span>
                  </div>
                  <Bar value={p.share / 100} label={tier(p.id)} />
                  <span className="text-xs text-muted-foreground">{perk(p)}</span>
                </li>
              ))}
            </ul>
          </Card>
          <Note>{t("never")}</Note>
        </div>
      </div>
      {dlg === "offer" && <OfferDialog onOpenChange={close} />}
      {dlg === "loyalty" && <LoyaltyDialog onOpenChange={close} />}
    </SalesFrame>
  )
}
