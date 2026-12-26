import { setLocaleFrom } from "@/i18n/set-locale"
import { notFound } from "next/navigation"
import { getTranslations, setRequestLocale } from "next-intl/server"

import { MODULES } from "@/config/modules"
import { redirect } from "@/i18n/navigation"
import { isModuleEnabled } from "@/lib/modules"
import { placeholderSection, placeholderSections } from "@/lib/placeholder-sections"
import { EmptyState } from "@/components/ds/states"
import { PageContainer } from "@/components/shell/page"
import { ModuleOn } from "./module-on"

const resolve = (section: string) => placeholderSection(section, MODULES, isModuleEnabled)

export function generateStaticParams() {
  return placeholderSections(MODULES).map((section) => ({ section }))
}

export const dynamicParams = false

export async function generateMetadata({ params }: PageProps<"/[locale]/[section]">) {
  await setLocaleFrom(params)
  const { section } = await params
  const r = resolve(section)
  if (r?.kind !== "module") return {}
  return { title: (await getTranslations("shell.nav"))(r.labelKey as "settings") }
}

/** Placeholder for modules that aren't built yet (brief "Known gaps"). /profile goes to Settings › My account (D222). */
export default async function SectionPlaceholder({ params }: PageProps<"/[locale]/[section]">) {
  const { locale, section } = await params
  setRequestLocale(locale as "en" | "ar")
  const r = resolve(section)
  if (!r) notFound()
  if (r.kind === "redirect") return redirect({ href: r.href, locale: locale as "en" | "ar" })
  const t = await getTranslations("shell")
  const name = t(`nav.${r.labelKey}` as "nav.settings")

  return (
    <ModuleOn id={r.id}>
      <PageContainer>
        <div className="rounded-xl border bg-card">
          <EmptyState icon={r.icon} title={t("placeholder.title", { module: name })} description={t("placeholder.description")} className="py-16" />
        </div>
      </PageContainer>
    </ModuleOn>
  )
}
