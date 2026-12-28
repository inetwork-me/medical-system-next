"use client"

import * as React from "react"

import { useRouter } from "@/i18n/navigation"
import { listHomecareUnits } from "@/lib/api"
import { holdsPermission } from "@/lib/permissions"
import { SkeletonCard } from "@/components/ds/states"
import { useAuthMode } from "@/components/shell/session"
import { HOME_CARE_HREF, ambulanceHref } from "./href"
import { HomeCareLiveFrame } from "./live-frame"
import { HomeCareLiveMap } from "./live-map"
import { OverviewLive } from "./overview-live"
import { useHcLive } from "./live-text"

/** Home care · Live map: the branch's real day on the API session, the design's sample map in the sample build. The crew goes to its own ambulance. */
export function LiveMapRoute() {
  const api = useAuthMode() === "api"
  if (!api) return <HomeCareLiveMap />
  return holdsPermission("homecare.view") ? <OverviewLive /> : <OwnAmbulance />
}

/** A crew member sees one ambulance, the one of today's shift: open it. Without a shift the Ambulances tab says that there is none. */
function OwnAmbulance() {
  const { tl } = useHcLive()
  const router = useRouter()
  React.useEffect(() => {
    const c = new AbortController()
    listHomecareUnits({ filter: "all", base: null }, 1, c.signal).then(
      (res) => {
        if (!c.signal.aborted) router.replace(res.data[0] ? ambulanceHref(String(res.data[0].id)) : `${HOME_CARE_HREF}/ambulances`)
      },
      () => {
        if (!c.signal.aborted) router.replace(`${HOME_CARE_HREF}/ambulances`)
      }
    )
    return () => c.abort()
  }, [router])
  return (
    <HomeCareLiveFrame>
      <div role="status" aria-label={tl("loading")}>
        <SkeletonCard className="min-h-80" />
      </div>
    </HomeCareLiveFrame>
  )
}
