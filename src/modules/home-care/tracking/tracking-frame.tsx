import { getLocale, getTranslations } from "next-intl/server"

import { Link } from "@/i18n/navigation"
import { getServerTenant } from "@/lib/hospital-server"
import { tenantName } from "@/lib/tenant"
import { CustomerLogo } from "@/components/brand/customer-logo"
import { NabdiLogo } from "@/components/brand/nabdi-logo"
import { Button } from "@/components/ui/button"

/** The frame of the tracking page on the API, made on the server: the hospital's name and logo show at once, before any script runs. */
export async function TrackingFrame({ children }: { children: React.ReactNode }) {
  const locale = await getLocale()
  const t = await getTranslations("homeCare")
  const tn = await getServerTenant()
  const other = locale === "ar" ? "en" : "ar"
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-muted/40">
      <header className="flex items-center gap-3 border-b bg-card px-4 py-3">
        <CustomerLogo src={tn.logoUrl} size={32} />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-semibold text-foreground">{tenantName(tn, locale) || tn.nameEn}</span>
          <span className="text-xs text-muted-foreground">{t("title")}</span>
        </div>
        <Button variant="ghost" size="sm" asChild>
          <Link href="/t" locale={other} lang={other} prefetch={false}>
            {locale === "ar" ? "English" : "العربية"}
          </Link>
        </Button>
      </header>
      <main className="flex flex-1 flex-col gap-4 p-4">{children}</main>
      <footer className="flex items-center justify-center gap-2 border-t bg-card py-4 text-xs text-muted-foreground">
        <span>{t("tracking.poweredBy")}</span>
        <NabdiLogo height={14} locale={locale} />
      </footer>
    </div>
  )
}
