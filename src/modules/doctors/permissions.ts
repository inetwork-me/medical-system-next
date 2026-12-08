"use client"

import * as React from "react"

import { holdsPermission, subscribeSignedIn } from "@/lib/permissions"

/** True while the signed-in user holds any of these permissions (the API checks them again; this only hides or disables). */
export function useSignedInPermission(names: string[]): boolean {
  return React.useSyncExternalStore(
    subscribeSignedIn,
    () => names.some((n) => holdsPermission(n)),
    () => false
  )
}
