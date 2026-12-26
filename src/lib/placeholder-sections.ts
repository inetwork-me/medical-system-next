import type { IconName } from "@/components/ds/icon"
import type { ModuleDef, ModuleId } from "@/config/modules"

/** Addresses under /[section] that have a page of their own elsewhere. "My profile" is Settings › My account (D222). */
const MOVED: Record<string, string> = { profile: "/settings/account" }

type Mod = Pick<ModuleDef, "id" | "href" | "icon" | "labelKey" | "built">

export type PlaceholderSection = { kind: "redirect"; href: string } | { kind: "module"; id: ModuleId; icon: IconName; labelKey: string }

/** Every address /[section] serves: the moved ones and the modules that aren't built yet. Any other address is not found. */
export function placeholderSections(modules: Mod[]): string[] {
  return [...modules.filter((m) => !m.built).map((m) => m.href.slice(1)), ...Object.keys(MOVED)]
}

/** What /[section] shows at an address; null = not found (an unknown address, or a module that's off for the branch). */
export function placeholderSection(section: string, modules: Mod[], isEnabled: (id: ModuleId) => boolean): PlaceholderSection | null {
  if (Object.hasOwn(MOVED, section)) return { kind: "redirect", href: MOVED[section] }
  const m = modules.find((x) => !x.built && x.href === `/${section}`)
  return m && isEnabled(m.id) ? { kind: "module", id: m.id, icon: m.icon, labelKey: m.labelKey } : null
}
