"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { usePathname } from "@/i18n/navigation"
import { activeModule } from "@/lib/modules"
import { moduleById, type ModuleId } from "@/config/modules"
import { useIsMobile } from "@/hooks/use-media-query"
import { Icon, type IconName } from "@/components/ds/icon"
import { FilterChip } from "@/components/ds/module-controls"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Drawer, DrawerBody, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer"
import { DropdownMenuItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger } from "@/components/ui/dropdown-menu"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { allFlows, flowsDone, pageFlows, startFlow, useFlowText } from "./flow-host"
import { FlowRoles } from "./flow-roles"
import type { FlowDef } from "./logic"

/*
 * Quick tour (user menu): every guided flow of the module you're on, without going to Help. Desktop: a sub-menu of the
 * page's flows (its tab's first, ✓ once done this session) + "All tours (n)", which opens every flow in a sheet in place.
 * Phones: the bottom sheet's "Quick tour" row opens a second sheet with the same list. On pages with no flows of their own
 * (Dashboard, Help) "Quick tour" opens All tours. Each flow shows who it's for as tags. Hidden when no flow is available.
 */

/** Starts a flow once the menu or sheet that started it has closed, so its first step isn't under it. */
const startSoon = (id: string) => window.setTimeout(() => startFlow(id), 60)

const countAll = () => allFlows().reduce((n, g) => n + g.flows.length, 0)

function useModuleName() {
  const tn = useTranslations("shell.nav")
  return (module: string) => (module === "settings" ? tn("settings") : tn((moduleById(module as ModuleId)?.labelKey ?? module) as "dashboard"))
}
const moduleIcon = (module: string): IconName => (module === "settings" ? "setting-2" : (moduleById(module as ModuleId)?.icon ?? "routing-2"))

/** The module the page belongs to, for All tours' first filter ("all" off a module). */
function pageModule(pathname: string): string {
  if (pathname === "/settings" || pathname.startsWith("/settings/")) return "settings"
  const m = activeModule(pathname)
  return m && m.id !== "dashboard" ? m.id : "all"
}

/* ------------------------------------------------------------------ desktop · user menu */

function FlowMenuItem({ f, done }: { f: FlowDef; done: boolean }) {
  const x = useFlowText(f)
  return (
    <DropdownMenuItem className="h-auto min-h-9 items-start gap-2.5 rounded-md px-2.5 py-2" onSelect={() => startSoon(f.id)} data-quick-tour={f.id}>
      <Icon name={done ? "tick-circle" : "routing-2"} size={16} className={cn("mt-0.5", done ? "text-success" : "text-primary")} />
      <span className="min-w-0 flex-1 whitespace-normal">{x.title}</span>
    </DropdownMenuItem>
  )
}

/** "Quick tour" in the desktop user menu. `onAll` opens All tours (rendered by the menu's owner, outside the menu). */
export function QuickTourMenu({ onAll }: { onAll: () => void }) {
  const t = useTranslations("tour.quick")
  const pathname = usePathname()
  const total = countAll()
  if (!total) return null
  const list = pageFlows(pathname)
  const cls = "h-9 gap-2.5 rounded-md px-2.5"
  if (!list.length) {
    return (
      <DropdownMenuItem className={cls} onSelect={onAll} data-quick-tour="menu">
        <Icon name="routing-2" size={16} />
        <span>{t("title")}</span>
      </DropdownMenuItem>
    )
  }
  const done = flowsDone()
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger className={cls} data-quick-tour="menu">
        <Icon name="routing-2" size={16} />
        <span>{t("title")}</span>
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="w-80 rounded-xl p-1.5" data-quick-tour="sub">
        {list.map((f) => (
          <FlowMenuItem key={f.id} f={f} done={done.has(f.id)} />
        ))}
        <DropdownMenuSeparator className="mx-0" />
        <DropdownMenuItem className={cls} onSelect={onAll} data-quick-tour="all">
          <Icon name="category" size={16} />
          <span>{t("all", { n: total })}</span>
        </DropdownMenuItem>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}

/* ------------------------------------------------------------------ phones · user menu */

/** Is there anything for Quick tour to show? (The mobile user menu hides its row otherwise.) */
export const hasTours = () => countAll() > 0

function FlowSheetRow({ f, done, onPick }: { f: FlowDef; done: boolean; onPick: () => void }) {
  const x = useFlowText(f)
  return (
    <li>
      <button
        type="button"
        onClick={onPick}
        className="flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-start text-sm text-foreground outline-none hover:bg-accent focus-visible:bg-accent"
      >
        <Icon name={done ? "tick-circle" : "routing-2"} size={20} className={done ? "text-success" : "text-primary"} />
        <span className="min-w-0 flex-1">{x.title}</span>
      </button>
    </li>
  )
}

/** Phones: the page's flows in a second bottom sheet, + All tours. Opened from the user menu's "Quick tour" row. */
export function MobileQuickTour({ open, onOpenChange, onAll }: { open: boolean; onOpenChange: (o: boolean) => void; onAll: () => void }) {
  const t = useTranslations("tour.quick")
  const pathname = usePathname()
  const list = open ? pageFlows(pathname) : []
  const done = open ? flowsDone() : new Set<string>()
  const close = () => onOpenChange(false)
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent data-quick-tour="sheet">
        <DrawerHeader>
          <DrawerTitle>{t("title")}</DrawerTitle>
          <DrawerDescription>{t("pageText")}</DrawerDescription>
        </DrawerHeader>
        <ul className="flex flex-col">
          {list.map((f) => (
            <FlowSheetRow
              key={f.id}
              f={f}
              done={done.has(f.id)}
              onPick={() => {
                close()
                startSoon(f.id)
              }}
            />
          ))}
          <li className="mt-1 border-t pt-1">
            <button
              type="button"
              onClick={() => {
                close()
                window.setTimeout(onAll, 60)
              }}
              className="flex h-12 w-full cursor-pointer items-center gap-3 rounded-md px-2 text-sm text-foreground outline-none hover:bg-accent focus-visible:bg-accent"
            >
              <Icon name="category" size={20} />
              {t("all", { n: countAll() })}
            </button>
          </li>
        </ul>
      </DrawerContent>
    </Drawer>
  )
}

/** Opens the page's flows on phones, or All tours straight away when the page has none. */
export const pageHasFlows = (pathname: string) => pageFlows(pathname).length > 0

/* ------------------------------------------------------------------ All tours */

function TourRow({ f, done, onStart }: { f: FlowDef; done: boolean; onStart: () => void }) {
  const t = useTranslations("tour.quick")
  const th = useTranslations("help.panel")
  const x = useFlowText(f)
  return (
    <li className="flex items-start gap-3 border-b py-3 last:border-b-0" data-tour-row={f.id}>
      <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg", done ? "bg-success-soft text-success-soft-foreground" : "bg-accent text-primary")}>
        <Icon name={done ? "tick-circle" : "routing-2"} size={16} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium text-foreground">
          {x.title}
          {done && <Badge className="bg-success-soft text-success-soft-foreground">{t("done")}</Badge>}
        </span>
        <span className="text-xs text-muted-foreground">{x.summary}</span>
        <span className="text-xs text-muted-foreground tabular-nums">
          {th("mins", { n: f.minutes })} · {t("steps", { n: f.steps.length })}
        </span>
        <FlowRoles role={x.role} className="pt-1" />
      </div>
      <Button variant="outline" size="sm" className="shrink-0 max-md:min-h-11" onClick={onStart} aria-label={`${done ? t("again") : t("start")} · ${x.title}`}>
        <Icon name={done ? "refresh" : "routing-2"} size={16} />
        {done ? t("again") : t("start")}
      </Button>
    </li>
  )
}

function AllToursBody({ initial, onStart }: { initial: string; onStart: (id: string) => void }) {
  const t = useTranslations("tour.quick")
  const name = useModuleName()
  const groups = allFlows()
  const done = flowsDone()
  const [picked, setPicked] = React.useState(initial)
  const only = groups.some((g) => g.module === picked) ? picked : "all"
  const shown = only === "all" ? groups : groups.filter((g) => g.module === only)
  return (
    <div className="flex flex-col gap-4">
      {groups.length > 1 && (
        <div role="group" aria-label={t("filter")} className="flex flex-wrap gap-2">
          <FilterChip selected={only === "all"} onClick={() => setPicked("all")} count={groups.reduce((n, g) => n + g.flows.length, 0)}>
            {t("everything")}
          </FilterChip>
          {groups.map((g) => (
            <FilterChip key={g.module} selected={only === g.module} onClick={() => setPicked(g.module)} count={g.flows.length}>
              {name(g.module)}
            </FilterChip>
          ))}
        </div>
      )}
      {shown.map((g) => (
        <section key={g.module} aria-labelledby={`tours-${g.module}`} className="flex flex-col">
          <h3 id={`tours-${g.module}`} className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
            <Icon name={moduleIcon(g.module)} size={16} />
            {name(g.module)}
          </h3>
          <ul className="flex flex-col">
            {g.flows.map((f) => (
              <TourRow key={f.id} f={f} done={done.has(f.id)} onStart={() => onStart(f.id)} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

/** All tours: every flow the user can run, by module, with a module filter (the page's module first picked). */
export function AllToursSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useTranslations("tour.quick")
  const pathname = usePathname()
  const mobile = useIsMobile()
  const start = (id: string) => {
    onOpenChange(false)
    startSoon(id)
  }
  const body = open && <AllToursBody initial={pageModule(pathname)} onStart={start} />
  if (mobile) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerContent data-quick-tour="all-sheet">
          <DrawerHeader>
            <DrawerTitle>{t("allTitle")}</DrawerTitle>
            <DrawerDescription>{t("allText")}</DrawerDescription>
          </DrawerHeader>
          <DrawerBody>{body}</DrawerBody>
        </DrawerContent>
      </Drawer>
    )
  }
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="end" className="w-[480px] gap-0 sm:max-w-[480px]" data-quick-tour="all-sheet">
        <div className="flex flex-col gap-1 border-b p-5 pe-12">
          <SheetTitle className="text-lg font-semibold">{t("allTitle")}</SheetTitle>
          <SheetDescription>{t("allText")}</SheetDescription>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">{body}</div>
      </SheetContent>
    </Sheet>
  )
}
