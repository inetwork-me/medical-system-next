"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useSelectedLayoutSegment } from "next/navigation"

import { useAuthMode } from "@/components/shell/session"
import { SampleOnly } from "../sample-only"
import { ExamFrame } from "./frame"
import { ExamImages } from "./images"
import { ExamImagesLive } from "./images-live"
import { ExamPrep } from "./prep"
import { ExamPrepLive } from "./prep-live"
import { ExamReportLive } from "./report-live"
import { ExamWrite } from "./write"
import { ExamWriteLive } from "./write-live"

/** The sample paper brings the PDF code with it: only the sample build loads it. */
const ExamReport = dynamic(() => import("./report").then((m) => m.ExamReport))

/** Imaging · Exam page: every page of it is on the API for a real sign-in. The sample build keeps the design's frame. */
export function ExamShell({ children }: { children: React.ReactNode }) {
  const live = useAuthMode() === "api"
  const segment = useSelectedLayoutSegment()
  if (live && (segment === null || segment === "prep" || segment === "write" || segment === "report")) return children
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

/** Imaging · Exam page · Printed report: on the API for a real sign-in, on the sample day in the sample build. */
export function ExamReportRoute() {
  return useAuthMode() === "api" ? <ExamReportLive /> : <ExamReport />
}
