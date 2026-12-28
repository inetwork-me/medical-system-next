"use client"

import type { ApiTreasuryLedgerChart, ApiTreasuryLedgerEntry, ApiTreasuryLedgerPrint, ApiTreasuryName } from "@/lib/api"
import type { Bi } from "@/lib/mock/bi"
import { clock, riyadhToday, riyals } from "../live-parts"
import type { CostCentre } from "./accounts"
import en from "../../../../messages/en/treasury.json"
import ar from "../../../../messages/ar/treasury.json"
import { BLANK, entryPdf, ledgerPdf, pagesOf, type PrintNames } from "./print"
import type { JournalEntry, JournalLine } from "./types"

/* The printed ledger with the server's rows: the same paper as print.ts, with the hospital's own names, chart, signatures and verification code. */

type Lang = "en" | "ar"
const BRANCH_LINE: Record<Lang, string> = { en: en.ledger.live.branch, ar: ar.ledger.live.branch }
/** `branch` is the branch of the session. */
type Context = { chart: ApiTreasuryLedgerChart; print: ApiTreasuryLedgerPrint; code: string; branch: Bi }

const inLang = (x: ApiTreasuryName, lang: Lang) => (lang === "ar" ? x.name_ar || x.name_en : x.name_en)
const both = (x: ApiTreasuryName): Bi => ({ en: x.name_en, ar: x.name_ar || x.name_en })
/** The cost centres of the sample chart are a closed list; the server's are not. */
const line = (l: { cost_centre: string | null; debit: number; credit: number }, code: string): JournalLine => ({
  accountCode: code,
  costCentre: (l.cost_centre ?? undefined) as CostCentre | undefined,
  debit: riyals(l.debit),
  credit: riyals(l.credit),
})

/** Reviewed by is who closed the month; Approved by is signed by hand. */
function namesOf({ chart, print, branch }: Context, poster: (lang: Lang) => string): PrintNames {
  const account = new Map(chart.accounts.map((a) => [a.code, a]))
  const centre = new Map(chart.centres.map((c) => [c.code, c]))
  const o = print.organisation
  return {
    account: (code, lang) => account.get(code)?.[`name_${lang}`] ?? code,
    kind: (code, lang) => account.get(code)?.[`kind_${lang}`] ?? "",
    centre: (code, lang) => centre.get(code)?.[`name_${lang}`] ?? code,
    poster: (_, lang) => poster(lang),
    head: (lang) => ({
      name: inLang(o, lang),
      initialsOf: o.name_en || o.name_ar,
      branch: branch[lang] ? BRANCH_LINE[lang].replace("{branch}", branch[lang]) : "",
      cr: o.cr || "—",
      vat: o.vat || "—",
      reviewedBy: print.reviewed_by ? inLang(print.reviewed_by, lang) : BLANK,
      approvedBy: BLANK,
      today: riyadhToday(),
    }),
  }
}

/** One PDF a language, and how many pages each has. */
export async function ledgerPdfLive(period: string, langs: Lang[], c: Context) {
  const names = namesOf(c, () => "—")
  const ledgers = (c.print.accounts ?? []).map((a) => ({
    account: a.code,
    period,
    opening: riyals(a.opening),
    debit: riyals(a.debit),
    credit: riyals(a.credit),
    rows: a.rows.map((r) => {
      const l = line(r, a.code)
      const entry: JournalEntry = { id: r.no, date: r.date, period, source: { type: "manual", id: r.ref ?? undefined }, description: { en: r.description_en, ar: r.description_ar }, lines: [l], status: "posted", createdBy: "" }
      return { entry, line: l, debit: l.debit, credit: l.credit, balance: riyals(r.balance) }
    }),
  }))
  const files: { lang: Lang; blob: Blob }[] = []
  for (const lang of langs) files.push({ lang, blob: (await ledgerPdf(ledgers, { lang, code: c.code, preparedBy: both(c.print.prepared_by), names })).blob })
  return { files, pages: ledgers.reduce((n, l) => n + pagesOf(l), 0) }
}

/** `poster` is who approved the entry, or who or what posted it. */
export function entryPdfLive(e: ApiTreasuryLedgerEntry, lang: Lang, poster: string, c: Context) {
  const entry: JournalEntry = {
    id: e.no,
    date: e.date,
    period: e.period,
    source: { type: "manual", id: e.ref ?? undefined },
    description: { en: e.description_en, ar: e.description_ar },
    lines: e.lines.map((l) => line(l, l.account_code)),
    status: e.status,
    createdBy: "",
    postedAt: e.posted_at ? `${e.posted_at.slice(0, 10)} ${clock(e.posted_at)}` : undefined,
  }
  return entryPdf(entry, { lang, preparedBy: both(c.print.prepared_by), code: c.code, names: namesOf(c, () => poster) })
}
