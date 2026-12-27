"use client"

import * as React from "react"
import { useFormatter, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Icon } from "@/components/ds/icon"
import { MobileActionBar } from "@/components/shell/page"
import { Button } from "@/components/ui/button"

/*
 * Selection pieces for lists with row checkboxes (design v9.5, shared; Patients list today). Use with useRowSelection:
 * - SelectionBar (md+): replaces the list toolbar in place while 1+ rows are selected — ✕ · "3 selected" ·
 *   "Select all 1,284" (→ "All 1,284 selected" · "Clear") at the start, the list's actions at the end. Wraps on tablet.
 * - SelectionHeader (mobile): the row on top of the list in selection mode — ✕ · "3 selected" · "Select all", and the
 *   hint under it.
 * - BulkActionBar (mobile): replaces the bottom navigation — "3 patients selected" above the actions.
 */

type Common = {
  count: number
  /** Rows matching the current filter ("Select all 1,284"). */
  total: number
  /** "All matching" is on. */
  all: boolean
  onClear: () => void
  onSelectAll: () => void
  /** Select all is on its way (the ids are asked from the server). */
  selectingAll?: boolean
  /** Why Select all is switched off (more rows match than one action takes); the text shows next to it. */
  selectAllOff?: string
}

export function SelectionBar({ count, total, all, onClear, onSelectAll, selectingAll, selectAllOff, actions, className }: Common & { actions?: React.ReactNode; className?: string }) {
  const t = useTranslations("common.selection")
  const format = useFormatter()
  const n = (v: number) => format.number(v, "integer")
  return (
    <div
      role="toolbar"
      aria-label={t("label")}
      className={cn("flex min-h-11 flex-wrap items-center gap-x-2 gap-y-1.5 rounded-[10px] border border-primary bg-accent px-2 py-1.5", className)}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Button variant="ghost" size="icon-sm" onClick={onClear} aria-label={t("clear")}>
          <Icon name="close-circle" size={20} />
        </Button>
        <span className="text-sm font-medium text-foreground tabular-nums" aria-live="polite">
          {all ? t("allSelected", { total: n(total) }) : t("selected", { n: count })}
        </span>
        {all ? (
          <Button variant="link" size="sm" className="h-auto px-1" onClick={onClear}>
            {t("clearLink")}
          </Button>
        ) : (
          (count < total || selectAllOff) && (
            <>
              <Button variant="link" size="sm" className="h-auto px-1 tabular-nums" onClick={onSelectAll} disabled={!!selectAllOff} loading={selectingAll}>
                {t("selectAll", { total: n(total) })}
              </Button>
              {selectAllOff && <span className="text-xs text-muted-foreground">{selectAllOff}</span>}
            </>
          )
        )}
      </div>
      <div className="ms-auto flex flex-wrap items-center gap-2">{actions}</div>
    </div>
  )
}

export function SelectionHeader({ count, total, all, onClear, onSelectAll, selectingAll, selectAllOff, hint }: Common & { hint: React.ReactNode }) {
  const t = useTranslations("common.selection")
  const format = useFormatter()
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2 rounded-[10px] border border-primary bg-accent px-2 py-1.5">
        <Button variant="ghost" size="icon-sm" onClick={onClear} aria-label={t("clear")}>
          <Icon name="close-circle" size={20} />
        </Button>
        <span className="flex-1 text-sm font-medium text-foreground tabular-nums" aria-live="polite">
          {all ? t("allSelected", { total: format.number(total, "integer") }) : t("selected", { n: count })}
        </span>
        {!all && (count < total || selectAllOff) && (
          <Button variant="link" size="sm" className="h-auto px-1" onClick={onSelectAll} disabled={!!selectAllOff} loading={selectingAll}>
            {t("selectAllShort")}
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">{hint}</p>
      {selectAllOff && !all && <p className="text-xs text-muted-foreground">{selectAllOff}</p>}
    </div>
  )
}

export function BulkActionBar({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <MobileActionBar className="flex-col gap-2 pt-2">
      <p className="text-xs text-muted-foreground tabular-nums">{label}</p>
      <div className="flex gap-2 *:data-[slot=button]:h-10">{children}</div>
    </MobileActionBar>
  )
}
