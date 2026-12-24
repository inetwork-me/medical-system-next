"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import { Icon } from "@/components/ds/icon"
import { StatusBadge, type StatusTone } from "@/components/ds/status-badge"

export type ReturnRow = {
  id: string | number
  name: string
  /** The return's page; without one the name and the row are switched off (D49). */
  href?: string
  /** Marks the row the guided workflow opens. */
  flow?: string
  /** The authority chip. */
  to: string
  period: string
  due: { text: string; urgent: boolean; soon: boolean }
  /** "due 10 Dec" / "due tomorrow" in the compact list. */
  dueLine: string
  status: { text: string; tone: StatusTone }
  /** Submit, Open or Download; the table only. */
  action: React.ReactNode
}

/**
 * Widget / Rep Official, the card: "Official returns" over the table (compact: a list). The sample list and the real one fill the same
 * rows. `body` replaces the rows while they load, when they did not or when there are none; `note` is a second line under the text.
 */
export function ReturnsView({ rows, note, body, children }: { rows: ReturnRow[]; note?: string; body?: React.ReactNode; children?: React.ReactNode }) {
  const t = useTranslations("reports.returns")
  const tu = useTranslations("common.availability")
  return (
    <section aria-labelledby="rep-ret" className="@container/rt flex flex-col gap-4 rounded-xl border bg-card p-4 @4xl/rt:p-5">
      <header className="flex flex-col gap-1">
        <h2 id="rep-ret" className="text-lg font-semibold text-foreground">
          {t("title")}
        </h2>
        <p className="text-xs text-muted-foreground">{t("text")}</p>
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
      </header>
      {body ?? (
        <>
          <div className="hidden overflow-hidden rounded-lg border @4xl/rt:block">
            <table className="w-full table-fixed border-collapse text-sm">
              <colgroup>
                <col />
                <col className="w-[132px]" />
                <col className="w-[202px]" />
                <col className="w-[122px]" />
                <col className="w-[196px]" />
                <col className="w-[110px]" />
              </colgroup>
              <thead className="bg-muted">
                <tr>
                  {(["return", "to", "period", "due", "status"] as const).map((c) => (
                    <th key={c} className="h-10 px-2 text-start text-xs font-normal text-muted-foreground first:ps-4">
                      {t(`col.${c}`)}
                    </th>
                  ))}
                  <th className="h-10 pe-4">
                    <span className="sr-only">{t("col.action")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className={cn("border-t", r.due.soon && "bg-warning-soft/50")}>
                    <td className="px-2 py-3 ps-4">
                      {r.href ? (
                        <Link href={r.href} data-flow={r.flow} className="rounded-sm text-foreground outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">
                          {r.name}
                        </Link>
                      ) : (
                        <span data-unavailable className="text-foreground">
                          {r.name}
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-3">
                      <span className="inline-flex h-[22px] items-center rounded-full bg-accent px-2.5 text-xs text-primary">{r.to}</span>
                    </td>
                    <td className="px-2 py-3 text-muted-foreground">{r.period}</td>
                    <td className={cn("px-2 py-3", r.due.urgent ? "text-destructive" : "text-foreground")}>{r.due.text}</td>
                    <td className="px-2 py-3">
                      <StatusBadge tone={r.status.tone}>{r.status.text}</StatusBadge>
                    </td>
                    <td className="py-2 pe-4 text-end">{r.action}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="flex flex-col @4xl/rt:hidden">
            {rows.map((r) => {
              const line = (
                <>
                  <span aria-hidden className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
                    <Icon name="document-text" size={20} />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="text-sm text-foreground">{r.name}</span>
                    <span className="text-xs text-muted-foreground">{t("line", { to: r.to, period: r.period, due: r.dueLine })}</span>
                    <StatusBadge tone={r.status.tone} className="w-fit">
                      {r.status.text}
                    </StatusBadge>
                    {!r.href && <span className="text-xs text-muted-foreground">{tu("notAvailable")}</span>}
                  </span>
                  {r.href && <Icon name="arrow-right-1" size={24} className="mt-2 shrink-0 text-foreground" />}
                </>
              )
              return (
                <li key={r.id} className="border-b last:border-b-0">
                  {r.href ? (
                    <Link href={r.href} data-flow={r.flow} className="flex items-start gap-3 rounded-sm py-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                      {line}
                    </Link>
                  ) : (
                    <span data-unavailable className="flex items-start gap-3 py-3">
                      {line}
                    </span>
                  )}
                </li>
              )
            })}
          </ul>
        </>
      )}
      {children}
    </section>
  )
}
