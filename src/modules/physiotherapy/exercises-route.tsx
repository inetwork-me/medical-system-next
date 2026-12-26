"use client"

import { useAuthMode } from "@/components/shell/session"
import { Exercises } from "./exercises"
import { ExercisesLive } from "./exercises-live"

/** Physiotherapy · Exercise library: the group's real exercises on the API session, the design's sample exercises in the sample build. */
export function ExercisesRoute() {
  return useAuthMode() === "api" ? <ExercisesLive /> : <Exercises />
}
