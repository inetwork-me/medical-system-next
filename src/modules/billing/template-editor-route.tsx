"use client"

import { useAuthMode } from "@/components/shell/session"
import { TemplateEditorPage } from "./template-editor"
import { TemplateEditorLive } from "./template-editor-live"

/** Billing · Template editor: the group's real templates on the API session, the design's sample templates in the sample build. */
export function TemplateEditorRoute() {
  return useAuthMode() === "api" ? <TemplateEditorLive /> : <TemplateEditorPage />
}
