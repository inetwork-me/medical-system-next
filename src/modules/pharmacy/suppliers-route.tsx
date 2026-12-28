"use client"

import dynamic from "next/dynamic"

import { useAuthMode } from "@/components/shell/session"
import { PharmacySuppliersLive } from "./suppliers-live"

/** The sample page brings the sample batches with it: loaded in the sample build only. */
const PharmacySuppliers = dynamic(() => import("./suppliers").then((m) => m.PharmacySuppliers))

/** Pharmacy · Suppliers: the group's real figures on the API session, the design's sample figures in the sample build. */
export function PharmacySuppliersRoute() {
  return useAuthMode() === "api" ? <PharmacySuppliersLive /> : <PharmacySuppliers />
}
