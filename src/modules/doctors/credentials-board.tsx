"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { exportCredentials, remindAllCredentials, remindCredential } from "@/lib/api"
import { saveBlob, stamp, xlsxBlob } from "@/lib/export/files"
import { Icon, type IconName } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { Widget } from "@/components/ds/widget"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { RENEWAL_WINDOW, type CredBucket } from "./data"
import { DoctorsFrame } from "./frame"
import { DoctorName } from "./link"
import { RenewDialog } from "./renew-dialog"
import { useCredentialRights, useCredentialsBoard, rowStatus, type BoardRow } from "./credentials-source"
import { useDoctorsSummary } from "./list/source"
import { ltr, useDoctorText } from "./text"

const TILES: { k: CredBucket; icon: IconName; tile: string }[] = [
  { k: "expired", icon: "danger", tile: "bg-destructive-soft text-destructive-soft-foreground" },
  { k: "d30", icon: "timer-1", tile: "bg-warning-soft text-warning-soft-foreground" },
  { k: "d60", icon: "calendar-2", tile: "bg-info-soft text-info-soft-foreground" },
  { k: "valid", icon: "shield-tick", tile: "bg-success-soft text-success-soft-foreground" },
]
/** Board status tone: expired → destructive, ≤ 45 days → warning, ≤ 60 → info, later → success. */
const toneOf = (r: BoardRow) => {
  const s = rowStatus(r.days)
  return s === "expired" ? "destructive" : s === "due" ? "warning" : s === "soon" ? "info" : "success"
}

/**
 * Doctors · Credentials (module tab): 4 summary tiles (Expired · Within 30 days · Within 60 days · Valid; captions when
 * wide), then Widget / Credentials Board — "Renewals due" for the next 120 days sorted by expiry: table when wide
 * (doctor, credential, expiry, status, Remind + Renew for anything due), rows with Renew otherwise. Remind all in the
 * card header; Export in the tabs row.
 */
export function CredentialsBoard() {
  const t = useTranslations("doctors.board")
  const tn = useTranslations("doctors.creds.name")
  const na = useTranslations("common.availability")
  const tr = useTranslations("common.actions")("tryAgain")
  const { b, dates, locale } = useDoctorText()
  const src = useCredentialsBoard()
  const { canRenew, canExport } = useCredentialRights()
  const { reload: reloadTabs } = useDoctorsSummary()
  const [renewing, setRenewing] = React.useState<BoardRow | null>(null)
  const [busy, setBusy] = React.useState(false)
  const rows = src.rows
  const tiles = src.tiles
  const due = rows.filter((r) => rowStatus(r.days) !== "valid")
  const status = (r: BoardRow) => (r.days < 0 ? t("expiredAgo", { n: -r.days }) : t("left", { n: r.days }))
  // The captions of the two middle tiles say a reminder went out; sending is a third-party service that is not connected (D49).
  const caption = (k: CredBucket) =>
    k === "expired" ? t("cap.expired", { n: tiles?.blocked ?? 0 }) : k === "valid" ? t("cap.valid", { n: tiles?.doctors ?? 0 }) : t(`cap.${k}`)
  const captionNote = (k: CredBucket) => (src.live && (k === "d30" || k === "d60") ? na("thirdParty") : undefined)
  const sendNote = src.live ? ` · ${na("thirdParty")}` : ""

  const remind = async (r: BoardRow) => {
    if (!src.live) return void toast.success(t("reminded"), { description: t("remindedText") })
    try {
      await remindCredential(Number(r.doctor), r.type)
      toast.success(t("reminded"), { description: `${t("remindedText")}${sendNote}` })
    } catch {
      toast.error(t("remindFailed"), { description: t("loadFailedText"), retry: () => void remind(r) })
    }
  }
  const remindAll = async () => {
    if (!src.live) return void toast.success(t("remindedAll"), { description: t("remindedAllText", { n: new Set(due.map((r) => r.doctor)).size }) })
    setBusy(true)
    try {
      const res = await remindAllCredentials()
      toast.success(t("remindedAll"), { description: `${t("remindedAllText", { n: res.data.doctors })}${sendNote}` })
    } catch {
      toast.error(t("remindFailed"), { description: t("loadFailedText"), retry: () => void remindAll() })
    } finally {
      setBusy(false)
    }
  }
  const exportList = async () => {
    const file = `credentials-${stamp()}.xlsx`
    if (src.live) {
      try {
        saveBlob(await exportCredentials(locale === "ar" ? "ar" : "en"), file)
        toast.success(t("exported"), { description: t("exportedText", { file }) })
      } catch {
        toast.error(t("exportFailed"), { description: t("loadFailedText"), retry: () => void exportList() })
      }
      return
    }
    const head = [t("col.doctor"), t("col.credential"), t("col.expires"), t("col.status")]
    const body = rows.map((r) => [b(r.name), tn(r.type), dates.short(r.expires), status(r)])
    saveBlob(xlsxBlob(head, body, { sheet: t("sheet"), rtl: locale === "ar" }), file)
    toast.success(t("exported"), { description: t("exportedText", { file }) })
  }
  const person = (r: BoardRow) => (
    <div className="flex min-w-0 items-center gap-2.5">
      <Avatar size="sm">
        <AvatarFallback>{r.initials}</AvatarFallback>
      </Avatar>
      <DoctorName en={r.name.en} className="truncate text-sm font-medium">
        {b(r.name)}
      </DoctorName>
    </div>
  )
  const renewBtn = (r: BoardRow) =>
    canRenew && (
      <Button data-flow={`dr-renew-${r.c.type}`} variant="outline" size="sm" onClick={() => setRenewing(r)}>
        {t("renew")}
      </Button>
    )
  const remindBtn = (r: BoardRow) =>
    canRenew && (
      <Button variant="outline" size="sm" onClick={() => void remind(r)}>
        <Icon name="sms" size={16} />
        {t("remind")}
      </Button>
    )

  return (
    <DoctorsFrame
      actions={
        canExport && (
          <Button variant="outline" onClick={() => void exportList()}>
            <Icon name="export" size={24} />
            {t("export")}
          </Button>
        )
      }
    >
      <div className="@container/tiles">
        <div data-flow="dr-cred-tiles" className="grid grid-cols-2 gap-3 @3xl/tiles:grid-cols-4 @3xl/tiles:gap-4">
          {TILES.map((x) => (
            <div key={x.k} title={captionNote(x.k)} className="flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4 @5xl/tiles:flex-row @5xl/tiles:items-center @5xl/tiles:gap-3">
              <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-lg", x.tile)}>
                <Icon name={x.icon} size={20} />
              </span>
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="text-xs text-muted-foreground">{t(`tile.${x.k}`)}</span>
                <span className="text-lg font-semibold tabular-nums">{tiles ? tiles.counts[x.k] : <Skeleton className="h-7 w-10" />}</span>
                <span className="hidden truncate text-xs text-muted-foreground @5xl/tiles:block">{tiles ? caption(x.k) : <Skeleton className="h-4 w-24" />}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      <Widget
        title={t("title")}
        description={t("text", { n: RENEWAL_WINDOW })}
        className="gap-4 p-4 md:p-5"
        action={
          canRenew &&
          due.length > 0 && (
            <Button variant="outline" size="sm" className="shrink-0" disabled={busy} onClick={() => void remindAll()}>
              <Icon name="sms" size={16} />
              {t("remindAll")}
            </Button>
          )
        }
      >
        {src.state === "loading" ? (
          <div className="flex flex-col gap-3 py-2" aria-busy="true">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : src.state === "error" ? (
          <EmptyState
            icon="danger"
            title={t("loadFailed")}
            description={t("loadFailedText")}
            className="py-10"
            actions={
              <Button variant="outline" onClick={src.reload}>
                {tr}
              </Button>
            }
          />
        ) : rows.length === 0 ? (
          <EmptyState icon="shield-tick" title={t("empty", { n: RENEWAL_WINDOW })} className="py-10" />
        ) : (
          <>
            <div className="hidden overflow-hidden rounded-lg border @4xl/widget:block">
              <table className="w-full table-fixed text-sm">
                <thead className="bg-muted text-xs text-muted-foreground">
                  <tr className="h-10">
                    <th scope="col" className="ps-4 text-start font-medium">{t("col.doctor")}</th>
                    <th scope="col" className="w-52 px-3 text-start font-medium">{t("col.credential")}</th>
                    <th scope="col" className="w-33 px-3 text-start font-medium">{t("col.expires")}</th>
                    <th scope="col" className="w-44 px-3 text-start font-medium">{t("col.status")}</th>
                    <th scope="col" className="w-48 pe-4">
                      <span className="sr-only">{t("renew")}</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {rows.map((r) => (
                    <tr key={r.doctor + r.type} className="h-13">
                      <td className="ps-4">{person(r)}</td>
                      <td className="px-3">
                        <bdi>{tn(r.type)}</bdi>
                      </td>
                      <td className="px-3 tabular-nums">{dates.short(r.expires)}</td>
                      <td className="px-3">
                        <StatusBadge tone={toneOf(r)}>{status(r)}</StatusBadge>
                      </td>
                      <td className="pe-4">
                        {rowStatus(r.days) !== "valid" && (
                          <div className="flex items-center justify-end gap-2">
                            {remindBtn(r)}
                            {renewBtn(r)}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="flex flex-col divide-y @4xl/widget:hidden">
              {rows.map((r) => (
                <li key={r.doctor + r.type} className="flex flex-col gap-2 py-3">
                  <div className="flex items-start gap-2.5">
                    <Avatar size="sm">
                      <AvatarFallback>{r.initials}</AvatarFallback>
                    </Avatar>
                    <div className="flex min-w-0 flex-1 flex-col">
                      <DoctorName en={r.name.en} className="text-sm font-medium">
                        {b(r.name)}
                      </DoctorName>
                      <span className="text-xs text-muted-foreground tabular-nums">{ltr(t("line", { credential: tn(r.type), date: dates.short(r.expires) }))}</span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <StatusBadge tone={toneOf(r)}>{status(r)}</StatusBadge>
                    {rowStatus(r.days) !== "valid" && renewBtn(r)}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </Widget>
      {renewing && (
        <RenewDialog
          doctorKey={renewing.doctor}
          type={renewing.type}
          onOpenChange={(o) => !o && setRenewing(null)}
          live={src.live ? { number: renewing.number, expires: renewing.expires, name: renewing.name, onRenewed: () => (src.reload(), reloadTabs()) } : undefined}
        />
      )}
    </DoctorsFrame>
  )
}
