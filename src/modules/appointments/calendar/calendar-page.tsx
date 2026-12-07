"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"

import { useAuthMode } from "@/components/shell/session"
import { TODAY } from "../data"
import { CalendarScreen } from "./calendar"
import { CalendarScreen as MockCalendarScreen } from "./mock/calendar"
import { riyadhNow } from "./data"
import { parseCalendarParams } from "./params"

/**
 * Calendar route: ?view= / ?date= read in the browser (works on static hosting). In `api` mode the screen runs on the API
 * with a missing date meaning today in Riyadh; in `mock` mode it is the sample-data calendar. The params are read once:
 * the screen keeps its own state afterwards, so changing the URL never remounts it.
 */
export function CalendarPage() {
  const live = useAuthMode() === "api"
  const sp = useSearchParams()
  const [initial] = React.useState(() =>
    parseCalendarParams(
      { view: sp.get("view") ?? undefined, date: sp.get("date") ?? undefined },
      live ? riyadhNow().today : TODAY,
    ),
  )
  if (!live) return <MockCalendarScreen key={`${initial.view}-${initial.date}`} initialView={initial.view} initialDate={initial.date} />
  return <CalendarScreen initialView={initial.view} initialDate={initial.date} />
}
