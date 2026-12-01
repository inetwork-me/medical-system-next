import { getTranslations } from "next-intl/server"

export type HelpPage = "home" | "guides" | "news" | "status" | "requests"

/** Page title: "Help & support" for Home, the tab name for the others. Help can't be turned off (no branch guard). */
export async function helpTitle(page: HelpPage) {
  if (page === "home") return (await getTranslations("shell.nav"))("help")
  return (await getTranslations("help.tabs"))(page)
}
