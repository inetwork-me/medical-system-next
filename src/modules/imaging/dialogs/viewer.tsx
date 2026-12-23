"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { openStudy, type PacsStudy } from "@/lib/integrations/pacs"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { Button } from "@/components/ui/button"
import { Latin, ScanImage } from "../parts"
import { useImgText } from "../text"
import type { ImagingExam } from "../types"

type Win = "default" | "brain" | "bone" | "soft" | "lung"
const WINDOWS: Win[] = ["default", "brain", "bone", "soft", "lung"]
const ZOOMS = [1, 1.25, 1.5, 2]

/**
 * In-app viewer (Open viewer): the study comes from the PACS adapter (lib/integrations/pacs.ts — mock series and
 * placeholder images until a PACS is connected). Series list, the image with its slice, window presets and zoom.
 */
export function ViewerDialog({ exams, onOpenChange }: { exams: ImagingExam[]; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("imaging.viewer")
  const { b, examName } = useImgText()
  const [studies, setStudies] = React.useState<{ exam: ImagingExam; study: PacsStudy }[]>([])
  const [sel, setSel] = React.useState<{ exam: number; series: number }>({ exam: 0, series: 0 })
  const [win, setWin] = React.useState<Win>("default")
  const [zoom, setZoom] = React.useState(0)
  const [slice, setSlice] = React.useState(0)

  React.useEffect(() => {
    let live = true
    Promise.all(exams.filter((e) => e.series.length).map(async (exam) => ({ exam, study: await openStudy(exam.id) }))).then((r) => live && setStudies(r))
    return () => {
      live = false
    }
  }, [exams])

  const cur = studies[sel.exam]
  const series = cur?.study.series[sel.series]
  const count = series?.count ?? 0
  const pick = (exam: number, s: number) => {
    setSel({ exam, series: s })
    setSlice(0)
  }

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={cur ? <bdi>{`${examName(cur.exam)} · `}<Latin>{cur.exam.id}</Latin></bdi> : t("loading")}
      icon="gallery"
      width="sm:max-w-240"
      secondary={
        <Button data-flow="im-v-close" variant="outline" onClick={() => onOpenChange(false)}>
          {t("close")}
        </Button>
      }
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-[220px_minmax(0,1fr)]">
        <nav data-flow="im-v-series" aria-label={t("series")} className="flex max-h-[420px] flex-col gap-3 overflow-y-auto">
          {studies.map((s, ei) => (
            <div key={s.exam.id} className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">{examName(s.exam)}</span>
              <ul className="flex flex-row gap-2 overflow-x-auto md:flex-col">
                {s.study.series.map((x, si) => {
                  const on = sel.exam === ei && sel.series === si
                  return (
                    <li key={x.uid} className="shrink-0">
                      <button
                        type="button"
                        aria-pressed={on}
                        onClick={() => pick(ei, si)}
                        className={cn(
                          "flex w-44 items-center gap-2 rounded-lg border p-1.5 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 md:w-full",
                          on ? "border-primary bg-accent" : "hover:bg-muted"
                        )}
                      >
                        <ScanImage kind={x.thumb} className="size-10 shrink-0 rounded" />
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate text-xs font-medium text-foreground">{b(x.label)}</span>
                          <span className="text-xs text-muted-foreground tabular-nums">{t("images", { n: x.count })}</span>
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="flex min-w-0 flex-col gap-3">
          <div className="relative overflow-hidden rounded-lg bg-[#0b0d10]">
            {series ? <ScanImage kind={series.thumb} window={win} zoom={ZOOMS[zoom]} slice={slice} className="mx-auto aspect-square w-full max-w-[420px]" /> : <div className="aspect-square w-full" />}
            {series && (
              <span className="absolute start-2 top-2 rounded bg-black/60 px-1.5 py-0.5 text-xs text-white tabular-nums">
                <bdi>{t("slice", { n: slice + 1, m: count })}</bdi>
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="icon-sm" onClick={() => setSlice((s) => Math.max(0, s - 1))} disabled={!series || slice === 0} aria-label={t("prev")}>
              <Icon name="arrow-left" size={18} />
            </Button>
            <Button variant="outline" size="icon-sm" data-flow="im-v-next" onClick={() => setSlice((s) => Math.min(count - 1, s + 1))} disabled={!series || slice >= count - 1} aria-label={t("next")}>
              <Icon name="arrow-right" size={18} />
            </Button>
            <span className="flex-1" />
            <Button variant="outline" size="icon-sm" onClick={() => setZoom((z) => Math.max(0, z - 1))} disabled={zoom === 0} aria-label={t("zoomOut")}>
              <Icon name="search-zoom-out" size={18} />
            </Button>
            <span className="w-12 text-center text-xs text-muted-foreground tabular-nums">
              <Latin>{`${Math.round(ZOOMS[zoom] * 100)}%`}</Latin>
            </span>
            <Button variant="outline" size="icon-sm" onClick={() => setZoom((z) => Math.min(ZOOMS.length - 1, z + 1))} disabled={zoom === ZOOMS.length - 1} aria-label={t("zoomIn")}>
              <Icon name="search-zoom-in" size={18} />
            </Button>
          </div>
          <div data-flow="im-v-window" className="-mx-1 overflow-x-auto px-1">
            <Segmented size="sm" value={win} onValueChange={setWin} aria-label={t("window")} className="w-max" options={WINDOWS.map((w) => ({ value: w, label: t(`win.${w}`) }))} />
          </div>
          {cur && (
            <p className="text-xs text-muted-foreground">
              <bdi>{t("from", { url: cur.study.url })}</bdi>
            </p>
          )}
        </div>
      </div>
    </ResponsiveDialog>
  )
}
