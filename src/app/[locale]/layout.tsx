import { setLocaleFrom } from "@/i18n/set-locale"
import type { Metadata, Viewport } from "next";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Providers } from "@/components/providers";
import { dirOf, routing } from "@/i18n/routing";
import { inter, plexArabic } from "@/lib/fonts";
import { STATIC_EXPORT } from "@/lib/static";
import { getServerTenant } from "@/lib/hospital-server";
import { tenantShort } from "@/lib/tenant";
import "../globals.css";

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

/** viewport-fit=cover, so env(safe-area-inset-*) works for sheets above the iPhone home bar (v12.2). */
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export async function generateMetadata({ params }: LayoutProps<"/[locale]">): Promise<Metadata> {
  await setLocaleFrom(params)
  const { locale } = await params;
  const loc = hasLocale(routing.locales, locale) ? locale : "en";
  const t = await getTranslations({ locale: loc, namespace: "common" });
  // v15.3: "{page} · Nabdi · {tenant short name}", e.g. "Billing · Nabdi · Al Noor".
  const short = tenantShort(await getServerTenant(), loc);
  const brand = short ? `${t("app.name")} · ${short}` : t("app.name");
  return { title: { default: brand, template: `%s · ${brand}` } };
}

export default async function LocaleLayout({ children, params }: LayoutProps<"/[locale]">) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  // Every page is rendered per request so Next can put the proxy's CSP nonce on its scripts (the static export has no request).
  if (!STATIC_EXPORT) await connection();
  const dir = dirOf(locale);

  return (
    <html lang={locale} dir={dir} className={`${inter.variable} ${plexArabic.variable}`} suppressHydrationWarning>
      <body className="min-h-dvh">
        <NextIntlClientProvider>
          <Providers dir={dir}>{children}</Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
