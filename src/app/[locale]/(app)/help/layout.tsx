import { setLocaleFrom } from "@/i18n/set-locale"

import { HelpAccess } from "@/modules/help/help-access"

/**
 * Help opens to staff when all its pages are ready (HLP-12): until then its routes show "not available yet" on a real session (the sample
 * build keeps the pages). With the preview on, always so in development, the pages that already run on the API open.
 */
export default async function HelpLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  const preview = process.env.NODE_ENV !== "production" || process.env.HIS_HELP_PREVIEW === "1"
  return <HelpAccess preview={preview}>{children}</HelpAccess>
}
