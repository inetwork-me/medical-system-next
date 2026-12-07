"use client"

import { csvBlob, zip } from "@/lib/export/files"
import type { Bi } from "@/lib/mock/bi"
import { org } from "@/lib/org"
import en from "../../../../messages/en/treasury.json"
import ar from "../../../../messages/ar/treasury.json"
import { COST_CENTRES, accountName } from "./accounts"
import { accountKind, bothNumeric, periodText, sideText } from "./format"
import type { AccountLedger } from "./store"

/*
 * v15.1 · Ledger as Excel and CSV (brief §1).
 * Excel: the header block (entity, CR, VAT, account, period) on top, then the printed columns; amounts are numbers with
 * the #,##0.00 format, Gregorian dates are real dates (dd/mm/yyyy) with the Hijri date as a text column, the header row is
 * frozen, brought-forward and closing rows are bold, one sheet per account.
 * CSV: the same columns, UTF-8 with a BOM so Arabic opens in Excel, no header block.
 */

type Lang = "en" | "ar"
const TEXT = { en: en.ledger.print, ar: ar.ledger.print }
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""))

type Cell = { s: string } | { n: number } | { d: string } | null
type Row = { cells: Cell[]; bold?: boolean }

function rowsOf(l: AccountLedger, lang: Lang): Row[] {
  const t = TEXT[lang]
  const p = periodText(l.period, lang)
  const ccName = (cc?: string) => (cc ? ((COST_CENTRES as Record<string, Bi>)[cc]?.[lang] ?? cc) : "")
  const before = new Date(Date.parse(`${p.from}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10)
  const side = (n: number) => sideText(n, lang === "ar")
  const out: Row[] = [{ cells: [{ s: bothNumeric(before).h }, { d: before }, null, null, { s: t.bf }, null, null, null, { n: Math.abs(l.opening) }, { s: side(l.opening) }], bold: true }]
  for (const r of l.rows) {
    out.push({
      cells: [
        { s: bothNumeric(r.entry.date).h },
        { d: r.entry.date },
        { s: r.entry.id },
        { s: r.entry.source.id ?? "" },
        { s: (r.entry.printDescription ?? r.entry.description)[lang] },
        { s: ccName(r.line.costCentre) },
        r.debit ? { n: r.debit } : null,
        r.credit ? { n: r.credit } : null,
        { n: Math.abs(r.balance) },
        { s: side(r.balance) },
      ],
    })
  }
  out.push({ cells: [null, null, null, null, { s: t.periodTotals }, null, { n: l.debit }, { n: l.credit }, null, null], bold: true })
  out.push({ cells: [null, { d: p.to }, null, null, { s: t.closing }, null, null, null, { n: Math.abs(l.closing) }, { s: side(l.closing) }], bold: true })
  return out
}
const headOf = (lang: Lang) => {
  const c = TEXT[lang].col
  return [c.hijri, c.greg, c.entry, c.ref, c.desc, c.cc, c.debit, c.credit, c.balance, c.side]
}

/** Excel serial day for an ISO date (1900 date system). */
const serial = (iso: string) => Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86_400_000)
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
const col = (i: number) => String.fromCharCode(65 + i)

/** The ledger workbook: one sheet per account. */
export function ledgerXlsx(ledgers: AccountLedger[], lang: Lang) {
  const t = TEXT[lang]
  const o = org()
  const x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
  // Styles: 0 text · 1 header (bold, grey) · 2 number · 3 date · 4 bold text · 5 bold number · 6 bold date · 7 title (bold 14)
  const styles = `${x}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.00"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/></numFmts><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="8"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="165" applyNumberFormat="1"/><xf fontId="1" applyFont="1"/><xf numFmtId="164" fontId="1" applyNumberFormat="1" applyFont="1"/><xf numFmtId="165" fontId="1" applyNumberFormat="1" applyFont="1"/><xf fontId="2" applyFont="1"/></cellXfs></styleSheet>`
  const sheetXml = (l: AccountLedger) => {
    const p = periodText(l.period, lang)
    const acct = lang === "ar" ? `${accountName(l.account, "ar")} · ${l.account}` : `${l.account} · ${accountName(l.account, "en")}`
    const block: string[][] = [
      [`${o.name[lang]} · ${t.title}`],
      [fill(t.crVat, { cr: o.cr, vat: o.vat })],
      [`${t.account}: ${acct} · ${t.accountType}: ${accountKind(l.account)[lang]}`],
      [`${t.period}: ${p.hSpan}${t.ah} · ${p.gSpan} · ${t.currency}: ${t.currencyValue}`],
    ]
    const HEAD = block.length + 2
    const text = (ref: string, s: string, st = 0) => `<c r="${ref}" t="inlineStr"${st ? ` s="${st}"` : ""}><is><t xml:space="preserve">${esc(s)}</t></is></c>`
    let xml = block.map((r, i) => `<row r="${i + 1}">${text(`A${i + 1}`, r[0], i === 0 ? 7 : 0)}</row>`).join("")
    xml += `<row r="${HEAD}">${headOf(lang)
      .map((h, i) => text(`${col(i)}${HEAD}`, h, 1))
      .join("")}</row>`
    rowsOf(l, lang).forEach((r, i) => {
      const y = HEAD + 1 + i
      const cells = r.cells
        .map((c, ci) => {
          const ref = `${col(ci)}${y}`
          if (!c) return ""
          if ("n" in c) return `<c r="${ref}" s="${r.bold ? 5 : 2}"><v>${c.n.toFixed(2)}</v></c>`
          if ("d" in c) return `<c r="${ref}" s="${r.bold ? 6 : 3}"><v>${serial(c.d)}</v></c>`
          return text(ref, c.s, r.bold ? 4 : 0)
        })
        .join("")
      xml += `<row r="${y}">${cells}</row>`
    })
    const widths = [12, 12, 15, 14, 46, 16, 14, 14, 15, 8]
    return `${x}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"${lang === "ar" ? ' rightToLeft="1"' : ""}><pane ySplit="${HEAD}" topLeftCell="A${HEAD + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${xml}</sheetData></worksheet>`
  }
  const names = ledgers.map((l) => `${l.account} ${accountName(l.account, lang, true)}`.replace(/[\\/?*[\]:]/g, " ").slice(0, 31))
  const files: [string, string][] = [
    [
      "[Content_Types].xml",
      `${x}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${ledgers.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    ],
    ["_rels/.rels", `${x}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    [
      "xl/workbook.xml",
      `${x}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
    ],
    [
      "xl/_rels/workbook.xml.rels",
      `${x}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${ledgers.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${ledgers.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    ],
    ["xl/styles.xml", styles],
    ...ledgers.map((l, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(l)] as [string, string]),
  ]
  return new Blob([zip(files)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })
}

/** CSV: the same columns for every account chosen (an Account column first when there are several), BOM, no header block. */
export function ledgerCsv(ledgers: AccountLedger[], lang: Lang) {
  const many = ledgers.length > 1
  const head = [...(many ? [TEXT[lang].account] : []), ...headOf(lang)]
  const rows: string[][] = []
  for (const l of ledgers)
    for (const r of rowsOf(l, lang))
      rows.push([
        ...(many ? [l.account] : []),
        ...r.cells.map((c) => (!c ? "" : "n" in c ? c.n.toFixed(2) : "d" in c ? bothNumeric(c.d).g : c.s)),
      ])
  return { blob: csvBlob(head, rows), rows: rows.length }
}
