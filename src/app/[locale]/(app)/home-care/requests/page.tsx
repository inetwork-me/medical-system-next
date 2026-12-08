import { setLocaleFrom } from "@/i18n/set-locale"

import { HomeCareRequests } from "@/modules/home-care/requests"
import { TabGuard, homeCareTitle } from "../tab"

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return { title: await homeCareTitle("requests") }
}

/** HomeCare · Requests. */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  await setLocaleFrom(params)
  return (
    <TabGuard tab="requests">
      <HomeCareRequests />
    </TabGuard>
  )
}
