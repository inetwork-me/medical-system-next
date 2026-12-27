"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { isModuleEnabled } from "@/lib/modules"
import { ActionMenu } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { StatusBadge } from "@/components/ds/status-badge"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { LONG_WAIT } from "../data"
import { clinicHref } from "../href"
import { ClinicTile, StatBox } from "../parts"
import { cardTone, useClinicText } from "../text"
import type { CardClinic } from "./source"

/**
 * Widget / Clinic Card (Clinics list): tile · name over "Floor · Wing" · ⋯; status badge; "Seen today" n / booked with a
 * 6px bar; Waiting / Avg wait / Doctors boxes (avg wait > 20 min in warning text); head of clinic + Open. A paused
 * clinic shows its note instead of today's figures. p-5 gap-4, rounded-xl.
 */
export function ClinicCard({ clinic: c }: { clinic: CardClinic }) {
  const { t, b, min, place, cardStatus } = useClinicText()
  const na = useTranslations("common.availability")("notAvailable")
  // v15.0: the Physiotherapy clinic opens the Physiotherapy module while it is on for the branch (its clinic page stays in the menu).
  const physio = c.key === "physio" && isModuleEnabled("physiotherapy")
  const href = physio ? "/physiotherapy" : clinicHref(c.key)
  // The clinic page (CLN-03) is not on the API yet: on the real session its links stay visible, switched off and labelled (D49).
  const linked = c.linked
  const paused = c.status === "paused"
  // v13.2 (Figma · Clinic Card · Home care): visits today / on the way / left today / staff.
  const home = c.kind === "homecare"
  // The real session has no opening hours on the card, and no home visits yet: the home parts stay and say so (D49, D106).
  const homeOff = home && !c.hours
  const seenLabel = home ? t("card.visitsToday") : t("card.seenToday")
  // v15.2: Doctors, Therapists, Dietitians or Practitioners — from the clinic's Nabdi specialty.
  const staff = c.staff
  return (
    <article className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-5" aria-label={b(c.name)}>
      <div className="flex items-center gap-3">
        <ClinicTile icon={c.icon} tone={c.tone} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h3 className="text-lg leading-6 font-semibold text-foreground">
            {linked ? (
              <Link data-flow="cl-open" href={href} className="rounded-sm outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">
                {b(c.name)}
              </Link>
            ) : (
              <UnavailableTip className="inline-block cursor-not-allowed rounded-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">{b(c.name)}</UnavailableTip>
            )}
          </h3>
          <p className="truncate text-xs text-muted-foreground">{homeOff ? `${t("placeHome", { place: place({ ...c, kind: "clinic" }) })} · ${na}` : place(c)}</p>
        </div>
        <ActionMenu
          title={b(c.name)}
          align="end"
          trigger={
            <Button variant="ghost" size="icon-sm" aria-label={t("clinicMenu")} className="self-start">
              <Icon name="more" size={16} />
            </Button>
          }
          groups={[
            [
              { key: "open", icon: "arrow-right-1", label: linked ? t("menu.open") : `${t("menu.open")} · ${na}`, href: clinicHref(c.key), disabled: !linked },
              ...(physio ? [{ key: "physio", icon: "activity" as const, label: t("menu.physio"), href }] : []),
              { key: "settings", icon: "setting-2", label: linked ? t("menu.settings") : `${t("menu.settings")} · ${na}`, href: clinicHref(c.key, "settings"), disabled: !linked },
            ],
          ]}
        />
      </div>

      <StatusBadge tone={cardTone(c)}>{cardStatus(c)}</StatusBadge>

      {paused ? (
        c.pauseNote && <p className="rounded-lg bg-muted p-3 text-xs text-muted-foreground">{b(c.pauseNote)}</p>
      ) : c.today ? (
        <>
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-muted-foreground">{seenLabel}</span>
              <span className="font-medium text-foreground tabular-nums" dir="ltr">
                {c.today.seen} / {c.today.booked}
              </span>
            </div>
            <Progress
              value={c.today.booked ? (c.today.seen / c.today.booked) * 100 : 0}
              className="h-1.5"
              aria-label={seenLabel}
            />
          </div>
          <div className="flex gap-2">
            <StatBox label={home ? t("card.onTheWay") : t("card.waiting")} value={c.today.waiting} />
            {home ? (
              <StatBox label={t("card.leftToday")} value={c.today.avgWait} />
            ) : (
              <StatBox
                label={t("card.avgWait")}
                value={min(c.today.avgWait)}
                valueClassName={cn(c.today.avgWait > LONG_WAIT && "text-warning-soft-foreground")}
              />
            )}
            <StatBox label={t(home ? "card.staff" : `card.${staff}`)} value={c.doctorCount ?? "—"} />
          </div>
        </>
      ) : (
        // Today's figures come from visits and shifts, which are not built yet: no number, and the card says so (D49).
        <>
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-muted-foreground">{seenLabel}</span>
              <span className="text-muted-foreground">{na}</span>
            </div>
            <Progress value={0} className="h-1.5" aria-label={`${seenLabel} · ${na}`} />
          </div>
          <div className="flex gap-2" title={na}>
            <StatBox label={t(home ? "card.onTheWay" : "card.waiting")} value="—" />
            <StatBox label={t(home ? "card.leftToday" : "card.avgWait")} value="—" />
            <StatBox label={t(home ? "card.staff" : `card.${staff}`)} value={c.doctorCount ?? "—"} />
          </div>
        </>
      )}

      <div className="mt-auto flex items-center gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <Avatar size="sm">
            <AvatarFallback>{c.head?.initials ?? "—"}</AvatarFallback>
          </Avatar>
          <span className="truncate text-xs text-muted-foreground">{c.head ? b(c.head.name) : na}</span>
        </div>
        {linked ? (
          <Button variant="outline" size="sm" asChild>
            <Link href={href}>
              {t("open")}
              <Icon name="arrow-right-1" size={16} />
            </Link>
          </Button>
        ) : (
          <UnavailableTip>
            <Button variant="outline" size="sm" disabled>
              {t("open")}
              <Icon name="arrow-right-1" size={16} />
            </Button>
          </UnavailableTip>
        )}
      </div>
    </article>
  )
}
