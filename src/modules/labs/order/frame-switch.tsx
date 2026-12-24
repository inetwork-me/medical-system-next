"use client"

import { useAuthMode } from "@/components/shell/session"
import { OrderFrame } from "./frame"
import { OrderFrameLive } from "./frame-live"

/** Lab · Order page: the real order on the API session, the design's sample order in the sample build. */
export function OrderFrameSwitch({ children }: { children: React.ReactNode }) {
  return useAuthMode() === "api" ? <OrderFrameLive /> : <OrderFrame>{children}</OrderFrame>
}
