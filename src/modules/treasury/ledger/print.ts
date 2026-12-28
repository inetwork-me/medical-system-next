"use client"

import { dateFormatter } from "@/i18n/dates"
import { A4, fontFamily, pdfFromCanvases } from "@/lib/export/pdf"
import type { Bi } from "@/lib/mock/bi"
import { org } from "@/lib/org"
import { BRANCH, TODAY } from "../data"
import { clock } from "../kit"
import en from "../../../../messages/en/treasury.json"
import ar from "../../../../messages/ar/treasury.json"
import { COST_CENTRES, SIGNERS, accountName } from "./accounts"
import { accountKind, amount2, balanceText, bothNumeric, periodText } from "./format"
import { personOf, type AccountLedger } from "./store"
import type { JournalEntry } from "./types"

/*
 * v15.1 · The formal printed ledger (Figma "Treasury · Ledger · Printed (A4)"): A4 landscape, drawn on canvas in the
 * Figma frame's own coordinates (1123 × 794) so it matches the design; Arabic is true RTL (the layout mirrors, the
 * text is shaped by the browser), not mirrored text. Rendered in the browser like every printed document in this
 * prototype (lib/export/pdf); swap for the server pipeline when the backend lands.
 *
 * Every page: header (entity, branch, CR and VAT from Settings › Organisation; title; page x of y and the verification
 * code), the account block, the ruled table opening with "Balance brought forward" and closing with "Page total" and
 * "Carried forward to page n+1" (last page: "Closing balance" and the period totals), the note, three equal signature
 * boxes and the footer. Rows never split: a fixed 10 entries a page.
 */

export const ROWS_PER_PAGE = 10
type Lang = "en" | "ar"
/** Where the names on the paper come from: the sample chart and people here, the server's on the real session (print-live.ts). */
export type PrintNames = {
  account: (code: string, lang: Lang) => string
  kind: (code: string, lang: Lang) => string
  centre: (code: string, lang: Lang) => string
  /** Who approved or posted an entry. */
  poster: (e: JournalEntry, lang: Lang) => string
  head: (lang: Lang) => { name: string; initialsOf: string; branch: string; cr: string; vat: string; reviewedBy: string; approvedBy: string; today: string }
}
type PrintText = (typeof en)["ledger"]["print"]
const TEXT: Record<Lang, PrintText> = { en: en.ledger.print, ar: ar.ledger.print }
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""))

const SAMPLE: PrintNames = {
  account: (code, lang) => accountName(code, lang),
  kind: (code, lang) => accountKind(code)[lang],
  centre: (code, lang) => (COST_CENTRES as Record<string, Bi>)[code]?.[lang] ?? code,
  poster: (e, lang) => personOf(e.approvedBy ?? e.createdBy).name[lang],
  head: (lang) => {
    const o = org()
    return { name: o.name[lang], initialsOf: o.name.en, branch: fill(TEXT[lang].branch, { branch: BRANCH[lang] }), cr: o.cr, vat: o.vat, reviewedBy: who(SIGNERS.reviewedBy, lang), approvedBy: who(SIGNERS.approvedBy, lang), today: TODAY }
  },
}

const W = 1123
const H = 794
const C = { fg: "#0F172B", muted: "#62748E", rule: "#0F172B", grid: "#CAD5E2", head: "#F1F5F9", soft: "#F8FAFC", badge: "#EFF6FF", primary: "#155DFC", box: "#CAD5E2" }
/** Column edges in the Figma frame (LTR): Hijri · Gregorian · Entry no. · Reference · Description · Cost centre · Debit · Credit · Balance. */
const COLS = [55, 135, 214, 307, 401, 694, 795, 884, 973, 1069]
const AMOUNT_COLS = new Set([6, 7, 8])
const TABLE_TOP = 166
const HEAD_H = 27
const ROW_H = 24.25

type Draw = ReturnType<typeof painter>
function painter(lang: Lang) {
  const rtl = lang === "ar"
  const family = fontFamily()
  const canvas = document.createElement("canvas")
  canvas.width = Math.round(A4.landscape.w * 2)
  canvas.height = Math.round(A4.landscape.h * 2)
  const ctx = canvas.getContext("2d")!
  ctx.scale(canvas.width / W, canvas.height / H)
  ctx.fillStyle = "#FFFFFF"
  ctx.fillRect(0, 0, W, H)
  ctx.direction = rtl ? "rtl" : "ltr"
  ctx.textBaseline = "middle"
  /** Mirror an x from the Figma (LTR) frame. */
  const X = (x: number) => (rtl ? W - x : x)
  const fit = (s: string, max: number) => {
    if (ctx.measureText(s).width <= max) return s
    let t = s
    while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1)
    return `${t}…`
  }
  /** Text at a logical position: start = the reading start (left in EN, right in AR), end = the other edge. */
  const text = (s: string, x: number, y: number, o: { size?: number; weight?: number; color?: string; align?: "start" | "end" | "center"; max?: number } = {}) => {
    ctx.font = `${o.weight ?? 400} ${o.size ?? 11}px ${family}`
    ctx.fillStyle = o.color ?? C.fg
    const align = o.align ?? "start"
    ctx.textAlign = align === "center" ? "center" : (align === "start") !== rtl ? "left" : "right"
    ctx.fillText(o.max ? fit(s, o.max) : s, X(x), y)
  }
  const rect = (x: number, y: number, w: number, h: number, fillColor?: string, stroke?: string, radius = 0) => {
    const left = rtl ? W - x - w : x
    ctx.beginPath()
    if (radius) ctx.roundRect(left, y, w, h, radius)
    else ctx.rect(left, y, w, h)
    if (fillColor) {
      ctx.fillStyle = fillColor
      ctx.fill()
    }
    if (stroke) {
      ctx.strokeStyle = stroke
      ctx.lineWidth = 1
      ctx.stroke()
    }
  }
  const line = (x1: number, y1: number, x2: number, y2: number, color = C.grid, width = 1) => {
    ctx.beginPath()
    ctx.moveTo(X(x1), y1)
    ctx.lineTo(X(x2), y2)
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.stroke()
  }
  return { canvas, ctx, text, rect, line, rtl }
}

type Frame = { lang: Lang; code: string; page: number; pages: number; title: string; subtitle: string; preparedBy: string; time: string; names: PrintNames }

/** Header, footer, note and the three signature boxes: the same on every page of every printed ledger document. */
function frame(d: Draw, f: Frame, noteY: number) {
  const t = TEXT[f.lang]
  const o = f.names.head(f.lang)
  const initials = o.initialsOf
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase()
  // Entity
  d.rect(55, 61, 38, 18, C.badge, undefined, 9)
  d.text(initials, 74, 70.5, { size: 12, weight: 700, color: C.primary, align: "center" })
  d.text(o.name, 103, 56, { size: 16, weight: 600 })
  d.text(o.branch, 103, 73, { size: 11, color: C.muted })
  d.text(fill(t.crVat, { cr: o.cr, vat: o.vat }), 103, 87, { size: 11, color: C.muted })
  // Title
  d.text(f.title, W / 2, 63, { size: 20, weight: 700, align: "center" })
  d.text(f.subtitle, W / 2, 83, { size: 11, color: C.muted, align: "center" })
  // Page and code
  d.text(fill(t.page, { x: f.page, y: f.pages }), 1068, 63, { size: 12, align: "end" })
  d.text(fill(t.code, { code: f.code }), 1068, 78, { size: 11, color: C.muted, align: "end" })
  d.line(55, 111, 1068, 111, C.rule, 1.5)
  // Note, signatures (equal boxes), footer
  d.text(t.note, 55, noteY, { size: 10, color: C.muted })
  const boxY = noteY + 19
  const boxW = 322
  const people: [string, string][] = [
    [t.prepared, f.preparedBy],
    [t.reviewed, o.reviewedBy],
    [t.approved, o.approvedBy],
  ]
  people.forEach(([label, name], i) => {
    const x = 55 + i * (boxW + 23.5)
    d.rect(x, boxY, boxW, 77, undefined, C.box, 6)
    d.text(label, x + 12, boxY + 16, { size: 10, color: C.muted })
    d.text(name, x + 12, boxY + 32, { size: 12, weight: 600, max: boxW - 24 })
    d.text(t.signLine, x + 12, boxY + 61, { size: 11, color: C.muted })
  })
  const fd = dateFormatter(f.lang)
  const printed = `${fd.h.dayMonth(o.today)} ${fd.h.year(o.today)}${t.ah} · ${fd.g.dayMonth(o.today)} ${fd.g.year(o.today)}`
  d.text(fill(t.printed, { date: printed, time: f.time, user: f.preparedBy }), 55, 748, { size: 10, color: C.muted })
  d.text(fill(t.footer, { code: f.code, x: f.page, y: f.pages }), 1068, 748, { size: 10, color: C.muted, align: "end" })
}

/** A signer the system does not know: the name is written by hand. */
export const BLANK = "________________"
/** "Nawaf Al-Mutlaq · accountant": a signer by id, or blank lines when the role has nobody. */
function who(id: string | undefined, lang: Lang) {
  if (!id) return BLANK
  const p = personOf(id)
  return p.role ? `${p.name[lang]} · ${p.role[lang]}` : p.name[lang]
}

/** How many printed pages an account's ledger takes. */
export const pagesOf = (l: Pick<AccountLedger, "rows">) => Math.max(1, Math.ceil(l.rows.length / ROWS_PER_PAGE))

type Cell = string
function tableRow(d: Draw, y: number, h: number, cells: Cell[], o: { bold?: boolean; fill?: string; span?: [number, number] } = {}) {
  if (o.fill) d.rect(COLS[0], y, COLS[COLS.length - 1] - COLS[0], h, o.fill)
  for (let i = 0; i < cells.length; i++) {
    const s = cells[i]
    if (!s) continue
    const x0 = COLS[i]
    const x1 = COLS[i + 1]
    const amount = AMOUNT_COLS.has(i)
    d.text(s, amount ? x1 - 6 : x0 + 6, y + h / 2 + 0.5, { size: 11, weight: o.bold ? 600 : 400, align: amount ? "end" : "start", max: x1 - x0 - 12 })
  }
}

type PrintLedger = Pick<AccountLedger, "account" | "period" | "opening" | "debit" | "credit" | "rows">
/** Draw one account's ledger pages (starting at page `first` of `total`). */
function ledgerPages(l: PrintLedger, lang: Lang, base: Omit<Frame, "page" | "lang" | "title" | "subtitle">, first: number) {
  const t = TEXT[lang]
  const p = periodText(l.period, lang)
  const out: HTMLCanvasElement[] = []
  const n = pagesOf(l)
  const ccName = (cc?: string) => (cc ? base.names.centre(cc, lang) : "—")
  let carried = l.opening
  let prevDate = new Date(Date.parse(`${p.from}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10)
  for (let i = 0; i < n; i++) {
    const d = painter(lang)
    const rows = l.rows.slice(i * ROWS_PER_PAGE, (i + 1) * ROWS_PER_PAGE)
    const last = i === n - 1
    // Account block
    const acct = lang === "ar" ? `${base.names.account(l.account, "ar")} · ${l.account}` : `${l.account} · ${base.names.account(l.account, "en")}`
    const period = `${p.hSpan}${t.ah} · ${p.gSpan}`
    const blocks: [number, string, string][] = [
      [55, t.account, acct],
      [278, t.accountType, base.names.kind(l.account, lang)],
      [472, t.period, period],
      [893, t.currency, t.currencyValue],
    ]
    for (const [x, label, value] of blocks) {
      d.text(label, x, 131, { size: 10, color: C.muted })
      d.text(value, x, 147, { size: 12, weight: 600, max: x === 472 ? 410 : 210 })
    }
    // Table
    const head = [t.col.hijri, t.col.greg, t.col.entry, t.col.ref, t.col.desc, t.col.cc, t.col.debit, t.col.credit, t.col.balance]
    let y = TABLE_TOP
    tableRow(d, y, HEAD_H, head, { fill: C.head })
    y += HEAD_H
    const bodyTop = y
    const bf = bothNumeric(prevDate)
    tableRow(d, y, ROW_H, [bf.h, bf.g, "—", "—", t.bf, "—", "—", "—", ""])
    // The brought-forward balance is bold (Figma).
    d.text(balanceText(carried, lang === "ar"), COLS[9] - 6, y + ROW_H / 2 + 0.5, { size: 11, weight: 600, align: "end" })
    y += ROW_H
    let pd = 0
    let pc = 0
    for (const r of rows) {
      const dd = bothNumeric(r.entry.date)
      const desc = (r.entry.printDescription ?? r.entry.description)[lang]
      tableRow(d, y, ROW_H, [dd.h, dd.g, r.entry.id, r.entry.source.id ?? "—", desc, ccName(r.line.costCentre), r.debit ? amount2(r.debit) : "—", r.credit ? amount2(r.credit) : "—", balanceText(r.balance, lang === "ar")])
      pd += r.debit
      pc += r.credit
      y += ROW_H
      prevDate = r.entry.date
    }
    const end = rows.length ? rows[rows.length - 1].balance : carried
    const totals: [string[], boolean][] = [[["", "", "", "", t.pageTotal, "", amount2(pd), amount2(pc), ""], true]]
    if (!last) totals.push([["", "", "", "", fill(t.carried, { n: first + i + 1 }), "", "", "", balanceText(end, lang === "ar")], true])
    else {
      totals.push([["", "", "", "", t.closing, "", "", "", balanceText(end, lang === "ar")], true])
      totals.push([["", "", "", "", t.periodTotals, "", amount2(l.debit), amount2(l.credit), ""], true])
    }
    for (const [cells] of totals) {
      tableRow(d, y, ROW_H, cells, { bold: true, fill: C.soft })
      y += ROW_H
    }
    // Ruling: full cell borders.
    for (const x of COLS) d.line(x, TABLE_TOP, x, y)
    d.line(COLS[0], TABLE_TOP, COLS[9], TABLE_TOP)
    for (let ry = bodyTop; ry <= y + 0.1; ry += ROW_H) d.line(COLS[0], ry, COLS[9], ry)
    carried = end
    frame(d, { ...base, lang, page: first + i, title: t.title, subtitle: t.subtitle }, Math.max(y + 20, 530))
    out.push(d.canvas)
  }
  return out
}

/** The printed ledger for one or more accounts in one language: one PDF, pages numbered through. */
export async function ledgerPdf(ledgers: PrintLedger[], o: { lang: Lang; code: string; preparedBy: Bi; names?: PrintNames }) {
  const pages = ledgers.reduce((n, l) => n + pagesOf(l), 0)
  const time = clock()
  const blob = await pdfFromCanvases(
    () => {
      const out: HTMLCanvasElement[] = []
      for (const l of ledgers) out.push(...ledgerPages(l, o.lang, { code: o.code, pages, preparedBy: o.preparedBy[o.lang], time, names: o.names ?? SAMPLE }, out.length + 1))
      return out
    },
    { title: `General ledger ${ledgers.map((l) => l.account).join(" ")} ${ledgers[0]?.period ?? ""}`, size: A4.landscape },
  )
  return { blob, pages }
}

/** Print entry: one journal entry as a one-page voucher in the same formal style. */
export async function entryPdf(e: JournalEntry, o: { lang: Lang; preparedBy: Bi; code?: string; names?: PrintNames }) {
  const t = TEXT[o.lang]
  const lang = o.lang
  const names = o.names ?? SAMPLE
  const time = clock()
  return pdfFromCanvases(
    () => {
      const d = painter(lang)
      const dd = bothNumeric(e.date)
      const fd = dateFormatter(lang)
      const status = t.status[e.status as keyof typeof t.status] ?? e.status
      const blocks: [number, string, string][] = [
        [55, t.entryNo, e.id],
        [278, t.entryDate, `${fd.h.dayMonth(e.date)} ${fd.h.year(e.date)}${t.ah} · ${dd.g}`],
        [592, t.sourceDoc, e.source.id ?? t.manual],
        [893, t.statusLabel, status],
      ]
      for (const [x, label, value] of blocks) {
        d.text(label, x, 131, { size: 10, color: C.muted })
        d.text(value, x, 147, { size: 12, weight: 600, max: 280 })
      }
      // Lines: account code · account · cost centre · memo · debit · credit (reusing the ledger's ruled grid).
      const cols = [55, 160, 520, 694, 884, 973, 1069]
      const row = (y: number, cells: string[], bold = false, fillColor?: string) => {
        if (fillColor) d.rect(cols[0], y, cols[6] - cols[0], ROW_H, fillColor)
        cells.forEach((s, i) => {
          const amount = i >= 4
          d.text(s, amount ? cols[i + 1] - 6 : cols[i] + 6, y + ROW_H / 2 + 0.5, { size: 11, weight: bold ? 600 : 400, align: amount ? "end" : "start", max: cols[i + 1] - cols[i] - 12 })
        })
      }
      let y = TABLE_TOP
      row(y, [t.col.code, t.col.account, t.col.cc, t.col.memo, t.col.debit, t.col.credit], false, C.head)
      y += ROW_H
      for (const l of e.lines) {
        row(y, [l.accountCode, names.account(l.accountCode, lang), l.costCentre ? names.centre(l.costCentre, lang) : "—", l.memo?.[lang] ?? "", l.debit ? amount2(l.debit) : "—", l.credit ? amount2(l.credit) : "—"])
        y += ROW_H
      }
      const td = e.lines.reduce((n, l) => n + l.debit, 0)
      const tc = e.lines.reduce((n, l) => n + l.credit, 0)
      row(y, ["", t.total, "", "", amount2(td), amount2(tc)], true, C.soft)
      y += ROW_H
      for (const x of cols) d.line(x, TABLE_TOP, x, y)
      for (let ry = TABLE_TOP; ry <= y + 0.1; ry += ROW_H) d.line(cols[0], ry, cols[6], ry)
      y += 22
      d.text(t.col.desc, 55, y, { size: 10, color: C.muted })
      d.text((e.printDescription ?? e.description)[lang], 55, y + 16, { size: 12, weight: 600, max: 1000 })
      const posted = e.postedAt ? `${names.poster(e, lang)} · ${e.postedAt.slice(11)}` : "—"
      d.text(t.postedBy, 600, y, { size: 10, color: C.muted })
      d.text(posted, 600, y + 16, { size: 12, weight: 600 })
      frame(d, { lang, code: o.code ?? e.id, page: 1, pages: 1, title: t.voucherTitle, subtitle: fill(t.voucherSub, { id: e.id }), preparedBy: o.preparedBy[lang], time, names }, Math.max(y + 50, 530))
      return [d.canvas]
    },
    { title: `Journal entry ${e.id}`, size: A4.landscape },
  )
}
