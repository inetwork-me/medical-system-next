"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { ApiError, exportControlledRegister, listRegisterBalances, listRegisterLines, type ApiRegisterBalance, type ApiRegisterLine } from "@/lib/api"
import { useDates } from "@/i18n/dates"
import { saveBlob } from "@/lib/export/files"
import { can } from "@/lib/permissions"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { useSessionUser } from "@/components/shell/session"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { usePaged } from "@/modules/stock/use-paged"
import { KvRows, ltr, num } from "./parts"

const lines = (page: number, signal: AbortSignal) => listRegisterLines(page, signal)
const balances = (page: number, signal: AbortSignal) => listRegisterBalances(page, signal)
/** The clock of the clinics, whatever the computer's own zone is. */
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Riyadh", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
const dayOf = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" })

/** Controlled drugs register of today at the session's branch: each line given, then the balance of every controlled product. */
export function RegisterDialogLive({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("sales.dialog.register")
  const ta = useTranslations("sales.actions")
  const tc = useTranslations("common.actions")
  const locale = useLocale()
  const ar = locale === "ar"
  const dates = useDates()
  const user = useSessionUser()
  const given = usePaged<ApiRegisterLine, Awaited<ReturnType<typeof listRegisterLines>>>(lines, 0)
  const stock = usePaged<ApiRegisterBalance, Awaited<ReturnType<typeof listRegisterBalances>>>(balances, 0)
  const [exporting, setExporting] = React.useState(false)
  const waiting = React.useRef<AbortController | null>(null)
  React.useEffect(() => () => waiting.current?.abort(), [])
  const short = (x: { short_en: string; short_ar: string }) => (ar ? x.short_ar : x.short_en)

  const download = () => {
    if (exporting) return
    setExporting(true)
    const c = new AbortController()
    waiting.current = c
    const file = `controlled-register-${dayOf.format(new Date())}.csv`
    exportControlledRegister(locale, c.signal).then(
      (blob) => {
        if (c.signal.aborted) return
        setExporting(false)
        saveBlob(blob, file)
        toast.success(t("exported", { file: ltr(file) }))
        onOpenChange(false)
      },
      (e: unknown) => {
        if (c.signal.aborted) return
        setExporting(false)
        if (e instanceof ApiError && e.code === "export_too_large") toast.warning(t("exportTooLarge"))
        else toast.error(t("exportFailed"), { retry: download })
      }
    )
  }

  const line = (x: ApiRegisterLine) =>
    t(x.id_checked ? "line" : "lineNoId", {
      time: ltr(clock.format(new Date(x.at))),
      product: short(x),
      qty: num(x.qty),
      patient: x.patient ? (ar ? x.patient.name_ar : x.patient.name_en) : "—",
      rx: x.rx_no ? ltr(x.rx_no) : "—",
    })
  const balance = (x: ApiRegisterBalance) => {
    if (!x.count) return t("noCount", { product: short(x), n: num(x.system) })
    if (x.count.shelf === x.system) return t("balanceText", { product: short(x), n: num(x.system) })
    return t("lastCount", { product: short(x), shelf: num(x.count.shelf), date: dates.dayMonth(dayOf.format(new Date(x.count.at))), n: num(x.system) })
  }
  const failed = given.phase === "error" || stock.phase === "error"
  const loading = !failed && (given.phase !== "ready" || stock.phase !== "ready")
  const retry = () => {
    if (given.phase === "error") given.reload()
    if (stock.phase === "error") stock.reload()
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="lock"
      title={t("title")}
      description={t("sub", { branch: ar ? user.branch.ar : user.branch.en })}
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {ta("cancel")}
        </Button>
      }
      primary={
        can("pharmacy", "export") && (
          <Button onClick={download} disabled={exporting} aria-busy={exporting}>
            {t("export")}
          </Button>
        )
      }
    >
      {failed ? (
        <div role="alert" className="flex flex-col items-start gap-3">
          <p className="text-sm text-muted-foreground">{t("loadFailed")}</p>
          <Button variant="outline" size="sm" onClick={retry}>
            {tc("tryAgain")}
          </Button>
        </div>
      ) : loading ? (
        <div role="status" aria-busy className="flex flex-col gap-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-12 w-full rounded-[10px]" />
          ))}
        </div>
      ) : (
        <>
          {given.rows.length ? (
            <ul className="flex flex-col gap-2">
              {given.rows.map((x) => (
                <li key={x.id} className="rounded-[10px] border p-3 text-sm text-foreground">
                  {line(x)}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">{t("empty")}</p>
          )}
          <More list={given} />
          {stock.rows.length > 0 && <KvRows boxed rows={stock.rows.map((x, i) => [i === 0 ? t("balance") : "", balance(x), x.count && x.count.shelf === x.system ? "success" : "warning"])} />}
          <More list={stock} />
        </>
      )}
    </ResponsiveDialog>
  )
}

function More({ list }: { list: { rows: unknown[]; meta: { page: number; last_page: number; total: number } | null; more: boolean; moreFailed: boolean; showMore: () => void } }) {
  const t = useTranslations("sales.dialog.register")
  const tp = useTranslations("sales.pharmacy")
  const ta = useTranslations("sales.actions")
  if (!list.meta || list.meta.last_page < 2) return null
  return (
    <div className="flex flex-col items-center gap-2">
      {list.meta.page < list.meta.last_page && (
        <Button variant="outline" size="sm" onClick={list.showMore} disabled={list.more}>
          {ta("showMore")}
        </Button>
      )}
      {list.moreFailed && (
        <p role="alert" className="text-xs text-destructive">
          {t("moreFailed")}
        </p>
      )}
      <p className="text-xs text-muted-foreground tabular-nums">{tp("showing", { n: num(list.rows.length), total: num(list.meta.total) })}</p>
    </div>
  )
}
