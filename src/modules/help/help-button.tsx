"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useTranslations } from "next-intl"

import { HELP_OPEN_EVENT } from "@/components/flows/flow-host"
import { useHelpOpen, useSampleData } from "@/components/shell/session"
import { Icon } from "@/components/ds/icon"
import { Button } from "@/components/ui/button"

// The panel and its texts load on the first press: the "?" itself adds no code and no request to a page (HLP-12).
const SamplePanel = dynamic(() => import("./panel").then((m) => m.HelpPanel), { ssr: false })
const LivePanel = dynamic(() => import("./panel-live").then((m) => m.LiveHelpPanel), { ssr: false })

/** Header / app bar "?" (ghost icon button): opens the help panel for the page you're on. It doesn't navigate. Not there while Help is closed (D448). */
export function HelpButton() {
  return useHelpOpen() ? <HelpButtonOn /> : null
}

function HelpButtonOn() {
  const t = useTranslations("help.panel")
  const sample = useSampleData()
  const [open, setOpen] = React.useState(false)
  // Once opened it stays mounted, so it can close with its animation.
  const [used, setUsed] = React.useState(false)
  const ref = React.useRef<HTMLButtonElement>(null)
  const show = () => {
    setUsed(true)
    setOpen(true)
  }
  // A finished guide's "Back to help" opens the panel for the page it ended on: from the ? that's on screen (the header's
  // or the mobile app bar's), or, on pages whose own page bar hides the app bar, from the first ? on the page.
  React.useEffect(() => {
    const asked = () => {
      const all = [...document.querySelectorAll<HTMLElement>("[data-tour=help]")]
      const owner = all.find((b) => b.offsetParent) ?? all[0]
      if (owner && owner === ref.current) {
        setUsed(true)
        setOpen(true)
      }
    }
    window.addEventListener(HELP_OPEN_EVENT, asked)
    return () => window.removeEventListener(HELP_OPEN_EVENT, asked)
  }, [])
  const Panel = sample ? SamplePanel : LivePanel
  return (
    <>
      <Button ref={ref} variant="ghost" size="icon" data-tour="help" aria-label={t("button")} aria-haspopup="dialog" onClick={show}>
        <Icon name="message-question" size={24} />
      </Button>
      {used && <Panel open={open} onOpenChange={setOpen} />}
    </>
  )
}
