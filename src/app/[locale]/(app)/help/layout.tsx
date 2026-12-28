import { setLocaleFrom } from "@/i18n/set-locale"

import { HelpAccess } from "@/modules/help/help-access"

/**
 * Help opens to staff when our articles for the modules of the branch are ready (HLP-12, `help_open` of GET /api/user): until then its routes show
 * "not available yet" on a real session (the sample build keeps the pages). With the preview on, always so in development, the pages open by address.
 */
export default async function HelpLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  const preview = process.env.NODE_ENV !== "production" || process.env.HIS_HELP_PREVIEW === "1"
  return <HelpAccess preview={preview}>{children}</HelpAccess>
}
