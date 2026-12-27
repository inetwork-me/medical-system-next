"use client"

import * as React from "react"
import { useSelectedLayoutSegment } from "next/navigation"

import { useAuthMode } from "@/components/shell/session"
import { SampleOnly } from "../sample-only"
import { ExamFrame } from "./frame"
import { ExamImages } from "./images"
import { ExamImagesLive } from "./images-live"
import { ExamPrep } from "./prep"
import { ExamPrepLive } from "./prep-live"
import { ExamWrite } from "./write"
import { ExamWriteLive } from "./write-live"

/** Imaging · Exam page: Images & findings, Prep & scan and Write report are on the API; the printed report tells a real session so. The sample build keeps the design's frame. */
export function ExamShell({ children }: { children: React.ReactNode }) {
  const live = useAuthMode() === "api"
  const segment = useSelectedLayoutSegment()
  if (live && (segment === null || segment === "prep" || segment === "write")) return children
  return (
    <SampleOnly>
      <ExamFrame>{children}</ExamFrame>
    </SampleOnly>
  )
}

/** Imaging · Exam page · Images & findings: on the API for a real sign-in, on the sample day in the sample build. */
export function ExamImagesRoute() {
  return useAuthMode() === "api" ? <ExamImagesLive /> : <ExamImages />
}

/** Imaging · Exam page · Prep & scan: on the API for a real sign-in, on the sample day in the sample build. */
export function ExamPrepRoute() {
  return useAuthMode() === "api" ? <ExamPrepLive /> : <ExamPrep />
}

/** Imaging · Exam page · Write report: on the API for a real sign-in, on the sample day in the sample build. */
export function ExamWriteRoute() {
  return useAuthMode() === "api" ? <ExamWriteLive /> : <ExamWrite />
}
