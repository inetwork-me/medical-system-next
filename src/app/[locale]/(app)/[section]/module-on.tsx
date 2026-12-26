"use client"

import { notFound } from "next/navigation"

import type { ModuleId } from "@/config/modules"
import { isModuleEnabled } from "@/lib/modules"

/** The signed-in user's branch is known in the browser only (PermissionsGate): a module that's off there is not found. */
export function ModuleOn({ id, children }: { id: ModuleId; children: React.ReactNode }) {
  if (!isModuleEnabled(id)) notFound()
  return children
}
