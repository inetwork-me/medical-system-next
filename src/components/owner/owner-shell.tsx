"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { Link, usePathname } from "@/i18n/navigation"

import { ownerSignOut } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Icon, type IconName } from "@/components/ds/icon"
import { toast } from "@/components/ds/toast"
import { LangButton } from "@/components/auth/parts"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { OwnerSessionProvider, useOwnerSession } from "./owner-session"

const NAV: { id: "dashboard" | "groups"; icon: IconName; href: string | null }[] = [
  { id: "dashboard", icon: "category", href: "/owner" },
  { id: "groups", icon: "hospital", href: "/owner/groups" },
]

const rowBase = "flex h-10 w-full items-center gap-3 rounded-md px-3 text-sm font-medium text-sidebar-foreground"

/** Owner menu: Dashboard (OWN-02) and Hospital groups (OWN-03). */
function OwnerNav() {
  const t = useTranslations("owner.shell")
  const tc = useTranslations("common.availability")
  const pathname = usePathname()
  const here = (href: string) => (href === "/owner" ? pathname === href : pathname.startsWith(href))
  return (
    <nav aria-label={t("mainNav")} className="flex flex-col gap-0.5">
      {NAV.map((n) =>
        n.href ? (
          <Link
            key={n.id}
            href={n.href}
            aria-current={here(n.href) ? "page" : undefined}
            className={cn(rowBase, "outline-none hover:bg-sidebar-accent focus-visible:ring-[3px] focus-visible:ring-ring/50", here(n.href) && "bg-sidebar-accent")}
          >
            <Icon name={n.icon} size={20} />
            <span className="flex-1 truncate text-start">{t(`nav.${n.id}`)}</span>
          </Link>
        ) : (
          <UnavailableTip key={n.id} className="flex cursor-not-allowed rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
            <button type="button" disabled aria-disabled="true" className={cn(rowBase, "cursor-not-allowed opacity-60")}>
              <Icon name={n.icon} size={20} />
              <span className="flex-1 truncate text-start">{t(`nav.${n.id}`)}</span>
              <span className="text-xs font-normal text-muted-foreground">{tc("notAvailable")}</span>
            </button>
          </UnavailableTip>
        )
      )}
    </nav>
  )
}

function Brand() {
  const t = useTranslations("owner.shell")
  const tc = useTranslations("common.app")
  return (
    <div className="flex items-center gap-2.5 px-2">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-sidebar-primary text-sidebar-primary-foreground">
        <Icon name="hospital" size={18} />
      </span>
      <span className="flex min-w-0 flex-col leading-tight">
        <span className="truncate text-base font-semibold text-foreground">{tc("name")}</span>
        <span className="truncate text-xs text-muted-foreground">{t("title")}</span>
      </span>
    </div>
  )
}

function TopBar({ onMenu }: { onMenu: () => void }) {
  const t = useTranslations("owner.shell")
  const locale = useLocale()
  const { state } = useOwnerSession()
  const [busy, setBusy] = React.useState(false)
  const name = state.status === "ready" ? state.owner.name : ""

  async function signOut() {
    setBusy(true)
    try {
      await ownerSignOut()
      window.location.replace(`/${locale}/owner/login`)
    } catch {
      setBusy(false)
      toast.error(t("signOutFailed"), { retry: () => void signOut() })
    }
  }

  return (
    <header className="flex h-16 shrink-0 items-center gap-2 border-b bg-background px-4 md:px-6">
      <Button variant="ghost" size="icon" className="lg:hidden" onClick={onMenu} aria-label={t("toggle")}>
        <Icon name="menu" size={20} />
      </Button>
      <div className="flex-1" />
      {name && (
        <div className="flex items-center gap-2" aria-label={t("signedInAs")}>
          <Avatar>
            <AvatarFallback>{name.trim().slice(0, 2).toUpperCase()}</AvatarFallback>
          </Avatar>
          <span className="hidden max-w-48 truncate text-sm font-medium sm:inline">{name}</span>
        </div>
      )}
      <LangButton />
      <Button variant="ghost" size="sm" onClick={() => void signOut()} disabled={busy}>
        <Icon name="logout" size={20} />
        {t("signOut")}
      </Button>
    </header>
  )
}

export function OwnerShell({ children }: { children: React.ReactNode }) {
  const t = useTranslations("owner.shell")
  const [open, setOpen] = React.useState(false)
  return (
    <OwnerSessionProvider>
      <div className="flex min-h-dvh bg-background">
        <aside className="hidden w-64 shrink-0 flex-col gap-6 border-e bg-sidebar px-3 pt-5 pb-4 lg:flex">
          <Brand />
          <OwnerNav />
        </aside>
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetContent side="start" className="flex w-64 flex-col gap-6 bg-sidebar px-3 pt-5 pb-4">
            <SheetHeader className="sr-only">
              <SheetTitle>{t("title")}</SheetTitle>
              <SheetDescription>{t("mainNav")}</SheetDescription>
            </SheetHeader>
            <Brand />
            <OwnerNav />
          </SheetContent>
        </Sheet>
        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar onMenu={() => setOpen(true)} />
          <main className="flex-1 p-4 md:p-6">{children}</main>
        </div>
      </div>
    </OwnerSessionProvider>
  )
}
