"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { showNabdiCatalogue } from "@/lib/integrations/nabdi"
import { foldSearch, nabdiGroups, nabdiSpecialty, searchNabdi, type NabdiSpecialty } from "@/lib/data/nabdi-specialties"
import { Icon } from "@/components/ds/icon"
import { Spinner } from "@/components/ds/spinner"
import { Command, CommandCheck, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from "@/components/ui/command"
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { useIsMobile } from "@/hooks/use-media-query"

/** "Not on Nabdi" (Other when the branch has Nabdi off): booked in the system only. */
export const NOT_ON_NABDI = "none"

type ControlProps = { id?: string; "aria-invalid"?: boolean; "aria-describedby"?: string; "aria-required"?: boolean }

/**
 * v15.2 · Nabdi specialty select (Figma file 3 · Clinics · Overlays 71:2 EN / 71:55 AR): the DS select trigger opening the
 * DS combobox list — search "Search Nabdi specialties", groups "Medicine · 24" / "Dentistry · 1" / "Dermatology & beauty
 * · 1" / "Therapy · 6", the chosen row tinted with a tick at the end, a divider, then "Not on Nabdi" with its hint. All
 * 24 Medicine rows render (scrolling list; Figma's "+ 20 more" stands for them). Search matches EN and AR, ignoring
 * Arabic diacritics and hamza forms. Mobile: the same content in a bottom sheet.
 *
 * `value` is a specialty code, NOT_ON_NABDI, or "" (not chosen yet). `list` is the catalogue of the real session (CLN-12);
 * without it the picker shows the sample catalogue. `loading` and `disabled` cover the wait for that list and its failure.
 */
export function NabdiSpecialtySelect({
  value,
  onChange,
  placeholder,
  label,
  control,
  list: catalogue,
  loading = false,
  disabled = false,
}: {
  value: string
  onChange: (code: string) => void
  placeholder?: string
  /** Sheet title on mobile (the field label). */
  label: string
  control?: ControlProps
  list?: NabdiSpecialty[]
  loading?: boolean
  disabled?: boolean
}) {
  const t = useTranslations("clinics.settings")
  const locale = useLocale()
  const ar = locale === "ar"
  const mobile = useIsMobile()
  const nabdiOn = showNabdiCatalogue()
  const [open, setOpen] = React.useState(false)
  const [query, setQuery] = React.useState("")
  const listId = React.useId()

  const picked = catalogue?.find((s) => s.code === value) ?? nabdiSpecialty(value)
  const noneLabel = nabdiOn ? t("notOnNabdi") : t("other")
  // Branch with Nabdi off: the word "Nabdi" is hidden; the list is still the clinic specialty list.
  const search = nabdiOn ? t("nabdiSearch") : t("specialtySearch")
  const shown = value === NOT_ON_NABDI ? noneLabel : picked ? (ar ? picked.nameAr : picked.nameEn) : ""
  const groups = nabdiGroups(searchNabdi(query, catalogue))
  const total = (key: string) => nabdiGroups(catalogue).find((g) => g.key === key)?.items.length ?? 0
  const q = foldSearch(query)
  const showNone = !q || foldSearch(`${t("notOnNabdi")} ${t("other")} ${t("notOnNabdiHint")}`).includes(q)

  const openChange = (o: boolean) => {
    setOpen(o)
    if (!o) setQuery("")
  }
  const pick = (code: string) => {
    onChange(code)
    setOpen(false)
    setQuery("")
  }

  const trigger = (
    <button
      type="button"
      role="combobox"
      aria-expanded={open}
      aria-controls={listId}
      aria-haspopup="listbox"
      {...control}
      data-placeholder={shown ? undefined : ""}
      disabled={loading || disabled}
      aria-busy={loading || undefined}
      onClick={mobile ? () => setOpen(true) : undefined}
      className="flex h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-input bg-card px-3 text-start text-sm shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-[3px] aria-invalid:ring-destructive/20 data-[state=open]:border-ring disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span className={cn("min-w-0 flex-1 truncate", (loading || !shown) && "text-muted-foreground")}>{loading ? t("specialtiesLoading") : shown || placeholder}</span>
      {loading ? <Spinner size="sm" /> : <Icon name="arrow-down" size={16} className="shrink-0 text-muted-foreground" />}
    </button>
  )

  const list = (
    <Command shouldFilter={false} loop className={cn(mobile && "rounded-none")}>
      <CommandInput value={query} onValueChange={setQuery} placeholder={search} aria-label={search} />
      <CommandList id={listId} className={cn(mobile ? "max-h-[60vh]" : "max-h-96")}>
        <CommandEmpty>{t("nabdiEmpty")}</CommandEmpty>
        {groups.map((g) => (
          <CommandGroup key={g.key} heading={t("nabdiGroup", { name: ar ? g.nameAr : g.nameEn, n: total(g.key) })}>
            {g.items.map((s) => (
              <CommandItem key={s.code} value={s.code} data-checked={value === s.code} onSelect={() => pick(s.code)}>
                <span className={cn("min-w-0 flex-1", value === s.code && "text-primary")}>{ar ? s.nameAr : s.nameEn}</span>
                <CommandCheck checked={value === s.code} />
              </CommandItem>
            ))}
          </CommandGroup>
        ))}
        {showNone && (
          <>
            {groups.length > 0 && <CommandSeparator />}
            <CommandGroup>
              <CommandItem value={NOT_ON_NABDI} data-checked={value === NOT_ON_NABDI} onSelect={() => pick(NOT_ON_NABDI)}>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className={cn(value === NOT_ON_NABDI && "text-primary")}>{noneLabel}</span>
                  <span className="text-xs text-muted-foreground">{t("notOnNabdiHint")}</span>
                </span>
                <CommandCheck checked={value === NOT_ON_NABDI} />
              </CommandItem>
            </CommandGroup>
          </>
        )}
      </CommandList>
    </Command>
  )

  if (mobile)
    return (
      <>
        {trigger}
        <Drawer open={open} onOpenChange={openChange}>
          <DrawerContent>
            <DrawerHeader>
              <DrawerTitle>{label}</DrawerTitle>
            </DrawerHeader>
            <div className="px-2 pb-4">{list}</div>
          </DrawerContent>
        </Drawer>
      </>
    )
  return (
    <Popover open={open} onOpenChange={openChange}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-72 p-0">
        {list}
      </PopoverContent>
    </Popover>
  )
}
