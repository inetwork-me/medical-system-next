"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link, usePathname } from "@/i18n/navigation"
import { bi } from "@/lib/mock/bi"
import { SESSION_USER } from "@/lib/mock/shell"
import { Icon, type IconName } from "@/components/ds/icon"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { AllToursSheet, MobileQuickTour, QuickTourMenu, hasTours, pageHasFlows } from "@/components/flows/quick-tour"
import { useLocaleSwitch } from "./use-shell"

type Item = { icon: IconName; label: string; href?: string; onSelect?: () => void; destructive?: boolean; lang?: string }

function useItems(): Item[] {
  const t = useTranslations("shell.nav")
  const tc = useTranslations("common.language")
  const { other, switchLocale } = useLocaleSwitch()
  return [
    { icon: "profile-circle", label: t("profile"), href: "/settings/account" },
    { icon: "setting-2", label: t("settings"), href: "/settings" },
    { icon: "language-square", label: tc("other"), onSelect: switchLocale, lang: other },
    { icon: "message-question", label: t("help"), href: "/help" },
    { icon: "logout", label: t("logout"), href: "/logout", destructive: true },
  ]
}

/** Quick tour sits after the language switch, before Help (the items before it: profile, settings, language). */
const BEFORE_TOUR = 3

/**
 * Desktop / tablet user menu (prototype: header avatar → "User menu", anchored bottom-end):
 * 260 wide, rounded-xl, shadow-md; header = avatar + name + e-mail; items 36px with 16 icons; Log out in destructive.
 * Quick tour: the page's guided flows in a sub-menu + All tours (components/flows/quick-tour).
 */
export function UserMenuButton() {
  const t = useTranslations("shell.header")
  const locale = useLocale()
  const items = useItems()
  const [allOpen, setAllOpen] = React.useState(false)
  return (
    <>
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label={t("accountMenu")} className="cursor-pointer rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <Avatar>
            <AvatarFallback>{SESSION_USER.initials}</AvatarFallback>
          </Avatar>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-65 overflow-hidden rounded-xl p-0">
        <div className="flex items-center gap-2.5 border-b p-3">
          <Avatar>
            <AvatarFallback>{SESSION_USER.initials}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-foreground">{bi(SESSION_USER.name, locale)}</p>
            <p className="truncate text-xs text-muted-foreground">
              <bdi dir="ltr">{SESSION_USER.email}</bdi>
            </p>
          </div>
        </div>
        <div className="flex flex-col gap-0.5 p-1.5">
          {items.slice(0, BEFORE_TOUR).map((it) => (
            <MenuEntry key={it.icon} it={it} />
          ))}
          <QuickTourMenu onAll={() => window.setTimeout(() => setAllOpen(true), 60)} />
          {items.slice(BEFORE_TOUR).map((it) => (
            <MenuEntry key={it.icon} it={it} />
          ))}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
    <AllToursSheet open={allOpen} onOpenChange={setAllOpen} />
    </>
  )
}

function MenuEntry({ it }: { it: Item }) {
  const cls = "h-9 gap-2.5 rounded-md px-2.5"
  const inner = (
    <>
      <Icon name={it.icon} size={16} />
      <span lang={it.lang}>{it.label}</span>
    </>
  )
  return (
    <>
      {it.destructive && <DropdownMenuSeparator className="mx-0" />}
      {it.href ? (
        <DropdownMenuItem asChild variant={it.destructive ? "destructive" : "default"} className={cls}>
          <Link href={it.href} prefetch={it.href === "/logout" ? false : undefined}>{inner}</Link>
        </DropdownMenuItem>
      ) : (
        <DropdownMenuItem onSelect={it.onSelect} className={cls}>
          {inner}
        </DropdownMenuItem>
      )}
    </>
  )
}

/** Mobile (prototype: app-bar avatar → bottom sheet): name + "role · branch" header, same items as a list. */
export function MobileUserMenu({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const locale = useLocale()
  const t = useTranslations("tour.quick")
  const pathname = usePathname()
  const items = useItems()
  const close = () => onOpenChange(false)
  const [quickOpen, setQuickOpen] = React.useState(false)
  const [allOpen, setAllOpen] = React.useState(false)
  const row = "flex h-12 w-full cursor-pointer items-center gap-3 rounded-md px-2 text-sm text-foreground outline-none hover:bg-accent focus-visible:bg-accent"
  const tour = (
    <li key="quick-tour">
      <button
        type="button"
        className={row}
        data-quick-tour="menu"
        onClick={() => {
          close()
          // The page's flows in a second sheet; straight to All tours when the page has none of its own.
          window.setTimeout(() => (pageHasFlows(pathname) ? setQuickOpen(true) : setAllOpen(true)), 60)
        }}
      >
        <Icon name="routing-2" size={20} />
        {t("title")}
      </button>
    </li>
  )
  return (
    <>
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>{bi(SESSION_USER.name, locale)}</DrawerTitle>
          <DrawerDescription>
            {bi(SESSION_USER.role, locale)} · {bi(SESSION_USER.branch, locale)}
          </DrawerDescription>
        </DrawerHeader>
        <ul className="flex flex-col">
          {items.flatMap((it, i) => {
            const cls = cn(
              "flex h-12 w-full cursor-pointer items-center gap-3 rounded-md px-2 text-sm text-foreground outline-none hover:bg-accent focus-visible:bg-accent",
              it.destructive && "text-destructive"
            )
            const entry = (
              <li key={it.icon} className={cn(it.destructive && "mt-1 border-t pt-1")}>
                {it.href ? (
                  <Link href={it.href} prefetch={it.href === "/logout" ? false : undefined} onClick={close} className={cls}>
                    <Icon name={it.icon} size={20} />
                    {it.label}
                  </Link>
                ) : (
                  <button type="button" onClick={() => { close(); it.onSelect?.() }} className={cls} lang={it.lang}>
                    <Icon name={it.icon} size={20} />
                    {it.label}
                  </button>
                )}
              </li>
            )
            return i === BEFORE_TOUR && hasTours() ? [tour, entry] : [entry]
          })}
        </ul>
      </DrawerContent>
    </Drawer>
    <MobileQuickTour open={quickOpen} onOpenChange={setQuickOpen} onAll={() => setAllOpen(true)} />
    <AllToursSheet open={allOpen} onOpenChange={setAllOpen} />
    </>
  )
}
