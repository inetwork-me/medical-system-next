"use client"

import * as React from "react"

import { readSignedIn, subscribeSignedIn } from "@/lib/permissions"
import { recordsTabsFor } from "./live-tabs-rules"

/** The tabs the API session may open, from the permissions it holds (D52); never from the mock role. Re-read when the session changes. */
export function useLiveTabs(): string[] {
  const key = React.useSyncExternalStore(subscribeSignedIn, () => recordsTabsFor(readSignedIn()?.held ?? [], readSignedIn()?.roles ?? []).join(","), () => "")
  return React.useMemo(() => (key ? key.split(",") : []), [key])
}
