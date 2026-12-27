"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { useTranslations } from "next-intl"

import { getAccountQuote, getAccountStatement, type ApiAccountQuote, type ApiAccountStatement } from "@/lib/api"
import { toast } from "@/components/ds/toast"

const QuotePaper = dynamic(() => import("./account-papers").then((m) => m.QuotePaper), { ssr: false })
const StatementPaper = dynamic(() => import("./account-papers").then((m) => m.StatementPaper), { ssr: false })

type Paper = { kind: "quote"; quote: ApiAccountQuote } | { kind: "statement"; statement: ApiAccountStatement } | null

/** Opens the papers of a business account for printing: put `paper` on the page. One at a time. */
export function useAccountPapers() {
  const t = useTranslations("sales.account")
  const tl = useTranslations("sales.counter.live")
  const [paper, setPaper] = React.useState<Paper>(null)
  const [opening, setOpening] = React.useState(false)
  const busy = React.useRef(false)

  const open = (read: () => Promise<Paper>, title: string) => {
    if (busy.current) return
    busy.current = true
    setOpening(true)
    const end = () => {
      busy.current = false
      setOpening(false)
    }
    read().then(
      (p) => {
        end()
        setPaper(p)
      },
      () => {
        end()
        toast.error(title, { description: tl("retryText"), retry: () => open(read, title) })
      }
    )
  }
  const done = () => setPaper(null)
  return {
    opening,
    printQuote: (no: string) => open(() => getAccountQuote(no).then((res) => ({ kind: "quote", quote: res.data })), t("quoteFailed")),
    printStatement: (id: number) => open(() => getAccountStatement(id).then((res) => ({ kind: "statement", statement: res.data })), t("statementFailed")),
    paper: paper?.kind === "quote" ? <QuotePaper quote={paper.quote} onDone={done} /> : paper?.kind === "statement" ? <StatementPaper statement={paper.statement} onDone={done} /> : null,
  }
}
