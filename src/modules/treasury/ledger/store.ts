"use client"

import type { Bi } from "@/lib/mock/bi"
import { SESSION_USER } from "@/lib/mock/shell"
import { isModuleEnabled, isTabEnabled } from "@/lib/modules"
import { readSignedIn } from "@/lib/permissions"
import { USERS, ME_USER } from "@/modules/settings/users-data"
import { writeAudit } from "@/modules/settings/store"
import { TODAY } from "../data"
import { clock, sessionStore } from "../kit"
import { LEDGER_PEOPLE, accountOf, type CostCentre } from "./accounts"
import { FIRST_PERIOD, OPENING, PERIODS_SEED, SEED_ENTRIES, SEED_EXPORT, SEED_PENDING } from "./seed"
import type { EntryStatus, ExportFormat, JournalEntry, JournalLine, LedgerExport, ManualType, Period, SourceType } from "./types"

/*
 * v15.1 · General ledger store: the seeded journal plus this session's entries (auto-posted from Treasury, Billing, Sales
 * and Stock; manual entries with approval; reversals), month closes, exports with their verification codes, and the
 * "Needs posting" queue. Posted entries are never edited or deleted: a correction is a reversal.
 */

export const r2 = (n: number) => Math.round(n * 100) / 100

type QueueItem = { key: string; at: string; draft: AutoDraft; error: string }
type State = {
  added: JournalEntry[]
  /** Status changes on seeded entries (reversed). */
  edits: Record<string, JournalEntry>
  periods: Record<string, Period>
  exports: LedgerExport[]
  queue: QueueItem[]
  /** Next entry number per YYMM. */
  seq: Record<string, number>
}

const seedSeq = () => {
  const out: Record<string, number> = {}
  for (const e of SEED_ENTRIES) {
    const k = e.id.slice(3, 7)
    out[k] = Math.max(out[k] ?? 1, Number(e.id.slice(8)) + 1)
  }
  return out
}
/** The session starts with the seeded entry waiting for approval (it takes the next November number). */
const startState = (): State => {
  const seq = seedSeq()
  const k = SEED_PENDING.period.slice(2, 4) + SEED_PENDING.period.slice(5, 7)
  const id = `JE-${k}-${String(seq[k] ?? 1).padStart(4, "0")}`
  return { added: [{ ...SEED_PENDING, id }], edits: {}, periods: {}, exports: [], queue: [], seq: { ...seq, [k]: (seq[k] ?? 1) + 1 } }
}
const EMPTY: State = startState()
const store = sessionStore<State>("ms.treasury.ledger", EMPTY)

/* ------------------------------------------------------------------ people */

/** The signed-in user (who exports, creates and approves). */
export const currentUser = () => readSignedIn()?.user ?? ME_USER
/** A person on the ledger by id: the ledger's own people, the session user, then Settings › Users. */
export function personOf(id: string): { name: Bi; role?: Bi } {
  if (LEDGER_PEOPLE[id]) return LEDGER_PEOPLE[id]
  if (id === ME_USER) return { name: SESSION_USER.name }
  const u = USERS.find((x) => x.id === id)
  return u ? { name: u.name, role: u.title } : { name: { en: id, ar: id } }
}

/* ------------------------------------------------------------------ reading */

let listCache: { s: State; list: JournalEntry[] } | null = null
function entriesOf(s: State): JournalEntry[] {
  if (listCache?.s === s) return listCache.list
  const list = [...SEED_ENTRIES.map((e) => s.edits[e.id] ?? e), ...s.added]
  listCache = { s, list }
  return list
}
let periodCache: { s: State; list: Period[] } | null = null
function periodsOf(s: State): Period[] {
  if (periodCache?.s === s) return periodCache.list
  const list = PERIODS_SEED.map((p) => s.periods[p.month] ?? p)
  periodCache = { s, list }
  return list
}
const read = () => store.read()
export const useEntries = () => store.useSlice(entriesOf)
export const useEntry = (id: string) => useEntries().find((e) => e.id === id)
export const usePeriods = () => store.useSlice(periodsOf)
export const useExports = () => store.useSlice((s) => s.exports)
export const useQueue = () => store.useSlice((s) => s.queue)
export const getEntries = () => entriesOf(read())
export const getPeriods = () => periodsOf(read())

/** Posted entries are on the ledger; an entry that was reversed stays on it, next to its reversal. */
export const onLedger = (e: JournalEntry) => e.status === "posted" || e.status === "reversed"
const byDate = (a: JournalEntry, z: JournalEntry) => a.date.localeCompare(z.date) || a.id.localeCompare(z.id)
const signedOf = (l: JournalLine) => r2(l.debit - l.credit)

export type LedgerRow = { entry: JournalEntry; line: JournalLine; debit: number; credit: number; balance: number }
export type AccountLedger = {
  account: string
  period: string
  /** Signed (debit +, credit −). */
  opening: number
  closing: number
  debit: number
  credit: number
  debits: number
  credits: number
  manual: number
  rows: LedgerRow[]
}

/** One account over one period: opening (brought forward), rows in date then entry order with the running balance, totals. */
export function accountLedger(list: JournalEntry[], account: string, period: string): AccountLedger {
  let opening = OPENING[account] ?? 0
  const rows: LedgerRow[] = []
  const posted = list.filter(onLedger).sort(byDate)
  for (const e of posted) {
    if (e.period >= period) break
    for (const l of e.lines) if (l.accountCode === account) opening = r2(opening + signedOf(l))
  }
  let bal = opening
  let debit = 0
  let credit = 0
  let debits = 0
  let credits = 0
  let manual = 0
  for (const e of posted) {
    if (e.period !== period) continue
    const lines = e.lines.filter((l) => l.accountCode === account)
    if (!lines.length) continue
    // One row per entry: an entry with two lines on the same account nets them.
    const d = r2(lines.reduce((n, l) => n + l.debit, 0))
    const c = r2(lines.reduce((n, l) => n + l.credit, 0))
    const dn = d >= c ? r2(d - c) : 0
    const cn = c > d ? r2(c - d) : 0
    bal = r2(bal + dn - cn)
    debit = r2(debit + dn)
    credit = r2(credit + cn)
    if (dn) debits++
    if (cn) credits++
    if (e.source.type === "manual") manual++
    rows.push({ entry: e, line: lines[0], debit: dn, credit: cn, balance: bal })
  }
  return { account, period, opening, closing: bal, debit, credit, debits, credits, manual, rows }
}

const accountCache = new Map<string, { list: JournalEntry[]; value: AccountLedger }>()
export function useAccountLedger(account: string, period: string) {
  const list = useEntries()
  const key = `${account}|${period}`
  const hit = accountCache.get(key)
  if (hit?.list === list) return hit.value
  const value = accountLedger(list, account, period)
  accountCache.set(key, { list, value })
  return value
}

/**
 * The last accepted cash count of a cash account at the end of a period. In the demo the counts were all accepted and
 * matched the seeded books, so the count is the seeded closing; anything posted since shows as a difference.
 */
const seedCounts = new Map<string, number>()
export function cashCount(account: string, period: string) {
  const key = `${account}|${period}`
  if (!seedCounts.has(key)) seedCounts.set(key, accountLedger(SEED_ENTRIES, account, period).closing)
  return seedCounts.get(key)!
}

export const periodOf = (date: string) => date.slice(0, 7)
const yymm = (period: string) => period.slice(2, 4) + period.slice(5, 7)
export const isClosed = (periods: Period[], month: string) => periods.find((p) => p.month === month)?.status === "closed" || month < FIRST_PERIOD
/** The first open period on or after this month (late documents post there). */
function nextOpen(periods: Period[], month: string) {
  let m = month
  for (let i = 0; i < 24 && isClosed(periods, m); i++) {
    const [y, mo] = m.split("-").map(Number)
    m = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, "0")}`
  }
  return m
}

/* ------------------------------------------------------------------ writing */

const stampNow = () => `${TODAY} ${clock()}`
function nextId(s: State, period: string): [string, State] {
  const k = yymm(period)
  const n = s.seq[k] ?? 1
  return [`JE-${k}-${String(n).padStart(4, "0")}`, { ...s, seq: { ...s.seq, [k]: n + 1 } }]
}
function save(s: State, e: JournalEntry): State {
  if (SEED_ENTRIES.some((x) => x.id === e.id)) return { ...s, edits: { ...s.edits, [e.id]: e } }
  const has = s.added.some((x) => x.id === e.id)
  return { ...s, added: has ? s.added.map((x) => (x.id === e.id ? e : x)) : [...s.added, e] }
}

export type LineError = "unbalanced" | "zero" | "account" | "bothSides" | "empty"
/** A journal entry must balance (Σdebit = Σcredit > 0), each line on one side, every account a posting account. */
export function checkLines(lines: JournalLine[]): LineError | null {
  const used = lines.filter((l) => l.debit || l.credit || l.accountCode)
  if (used.length < 2) return "empty"
  if (used.some((l) => !accountOf(l.accountCode)?.isPosting)) return "account"
  if (used.some((l) => (l.debit > 0 && l.credit > 0) || l.debit < 0 || l.credit < 0 || (!l.debit && !l.credit))) return "bothSides"
  const d = r2(used.reduce((n, l) => n + l.debit, 0))
  const c = r2(used.reduce((n, l) => n + l.credit, 0))
  if (d <= 0 || c <= 0) return "zero"
  if (d !== c) return "unbalanced"
  return null
}

const ledgerOn = () => isModuleEnabled("treasury") && isTabEnabled("treasury", "ledger")

export type AutoDraft = {
  date?: string
  source: { type: SourceType; id?: string }
  description: Bi
  lines: JournalLine[]
  createdBy?: string
  approvedBy?: string
  caption?: Bi
}

/**
 * Post an entry from a source document (posting rules in ./posting). Never blocks the source flow: when the ledger is off it
 * does nothing; when the entry can't post (unbalanced, unknown account) the document still saves and the entry waits in
 * the "Needs posting" queue. A document dated in a closed month posts to the next open one, with a note.
 */
export function postAuto(d: AutoDraft): string | null {
  if (!ledgerOn()) return null
  const lines = d.lines.filter((l) => l.debit || l.credit).map((l) => ({ ...l, debit: r2(l.debit), credit: r2(l.credit) }))
  try {
    const err = checkLines(lines)
    if (err) throw new Error(err)
    let s = read()
    const date = d.date ?? TODAY
    const periods = periodsOf(s)
    const wanted = periodOf(date)
    const period = nextOpen(periods, wanted)
    const late = period !== wanted
    const [id, next] = nextId(s, period)
    s = next
    const e: JournalEntry = {
      id,
      date: late ? `${period}-01` : date,
      period,
      source: d.source,
      description: d.description,
      lines,
      status: "posted",
      createdBy: d.createdBy ?? "system",
      approvedBy: d.approvedBy,
      postedAt: stampNow(),
      caption: d.caption,
      lateNote: late ? { en: `Dated ${date}; ${wanted} was closed, so it posts in ${period}.`, ar: `تاريخه ${date}؛ شهر ${wanted} مقفل فانترحّل في ${period}.` } : undefined,
    }
    store.commit(save(s, e))
    return id
  } catch (x) {
    const s = read()
    const item: QueueItem = { key: `${d.source.type}-${d.source.id ?? s.queue.length}-${Date.now()}`, at: stampNow(), draft: { ...d, lines }, error: x instanceof Error ? x.message : "error" }
    store.commit({ ...s, queue: [...s.queue, item] })
    return null
  }
}

/** Retry the "Needs posting" queue (after a month opens or an account is fixed). Returns how many posted. */
export function retryQueue() {
  const items = read().queue
  store.commit({ ...read(), queue: [] })
  let ok = 0
  for (const it of items) if (postAuto(it.draft)) ok++
  return ok
}

export type SendResult = { ok: true; id: string } | { ok: false; error: LineError | "closed" | "description" }
/** New journal entry (manual): balanced, in an open month, with a description; goes to the finance manager. */
export function sendManual(o: { date: string; type: ManualType; description: string; lines: { accountCode: string; costCentre?: CostCentre; debit: number; credit: number }[] }): SendResult {
  const lines = o.lines.filter((l) => l.accountCode || l.debit || l.credit).map((l) => ({ ...l, debit: r2(l.debit || 0), credit: r2(l.credit || 0) }))
  const err = checkLines(lines)
  if (err) return { ok: false, error: err }
  if (!o.description.trim()) return { ok: false, error: "description" }
  let s = read()
  if (isClosed(periodsOf(s), periodOf(o.date))) return { ok: false, error: "closed" }
  const [id, next] = nextId(s, periodOf(o.date))
  s = next
  const text = o.description.trim()
  const e: JournalEntry = { id, date: o.date, period: periodOf(o.date), source: { type: "manual" }, description: { en: text, ar: text }, lines, status: "pending", createdBy: currentUser(), manualType: o.type }
  store.commit(save(s, e))
  audit(`Sent journal entry ${id} for approval`, `أرسل القيد ${id} للاعتماد`)
  return { ok: true, id }
}

/** The next entry number a new manual entry dated `date` would take ("JE-2611-0539"). */
export const useNextId = (date: string) => store.useSlice((s) => `JE-${yymm(periodOf(date))}-${String(s.seq[yymm(periodOf(date))] ?? 1).padStart(4, "0")}`)

export type ApproveResult = "ok" | "self" | "closed" | "missing"
/** Approve (finance manager): it posts now. Whoever created it can't approve it. */
export function approveEntry(id: string, by = currentUser()): ApproveResult {
  const s = read()
  const e = entriesOf(s).find((x) => x.id === id)
  if (!e || e.status !== "pending") return "missing"
  if (e.createdBy === by) return "self"
  if (isClosed(periodsOf(s), e.period)) return "closed"
  store.commit(save(s, { ...e, status: "posted", approvedBy: by, postedAt: stampNow() }))
  audit(`Approved journal entry ${id}`, `اعتمد القيد ${id}`)
  return "ok"
}
export function rejectEntry(id: string, reason: string, by = currentUser()) {
  const s = read()
  const e = entriesOf(s).find((x) => x.id === id)
  if (!e || e.status !== "pending") return false
  store.commit(save(s, { ...e, status: "rejected", approvedBy: by, reason }))
  audit(`Rejected journal entry ${id}`, `رفض القيد ${id}`)
  return true
}

export type ReverseResult = { ok: true; id: string } | { ok: false; error: "reason" | "notPosted" | "closed" }
/**
 * Reverse entry: a new entry with the lines swapped, dated today, linked both ways. The original stays on the ledger,
 * marked reversed; it is never edited otherwise.
 */
export function reverseEntry(id: string, reason: string, by = currentUser()): ReverseResult {
  if (!reason.trim()) return { ok: false, error: "reason" }
  let s = read()
  const e = entriesOf(s).find((x) => x.id === id)
  if (!e || e.status !== "posted" || e.source.type === "reversal" || e.source.type === "opening") return { ok: false, error: "notPosted" }
  const period = nextOpen(periodsOf(s), periodOf(TODAY))
  if (isClosed(periodsOf(s), period)) return { ok: false, error: "closed" }
  const [rid, next] = nextId(s, period)
  s = next
  const rev: JournalEntry = {
    id: rid,
    date: TODAY,
    period,
    source: { type: "reversal", id: e.id },
    description: { en: `Reversal of ${e.id} · ${e.description.en}`, ar: `عكس القيد ${e.id} · ${e.description.ar}` },
    lines: e.lines.map((l) => ({ ...l, debit: l.credit, credit: l.debit })),
    status: "posted",
    createdBy: by,
    approvedBy: by,
    postedAt: stampNow(),
    reversalOf: e.id,
    reason: reason.trim(),
  }
  s = save(s, rev)
  s = save(s, { ...e, status: "reversed", reversedBy: rid })
  store.commit(s)
  audit(`Reversed journal entry ${e.id} with ${rid}`, `عكس القيد ${e.id} بالقيد ${rid}`)
  return { ok: true, id: rid }
}

/** Close a month (finance manager): nothing posts into it after this; late documents go to the next open month. */
export function closePeriod(month: string, by = currentUser()) {
  const s = read()
  const p = periodsOf(s).find((x) => x.month === month)
  if (!p || p.status === "closed") return false
  store.commit({ ...s, periods: { ...s.periods, [month]: { month, status: "closed", closedBy: by, closedAt: stampNow() } } })
  audit(`Closed the ${month} accounting period`, `قفل الفترة المحاسبية ${month}`)
  return true
}

/* ------------------------------------------------------------------ exports and verification */

/** FNV-1a over what the copy shows: the accounts' rows (entry, debit, credit) for the period. */
export function ledgerHash(list: JournalEntry[], accounts: string[], period: string) {
  let h = 0x811c9dc5
  const feed = (t: string) => {
    for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193) >>> 0
  }
  for (const a of accounts) {
    const l = accountLedger(list, a, period)
    feed(`${a}|${period}|${l.opening}`)
    for (const r of l.rows) feed(`${r.entry.id}:${r.debit}:${r.credit}`)
  }
  return h.toString(16).padStart(8, "0")
}
const ALPHA = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"
function codeFrom(seed: string) {
  let h = 0x811c9dc5
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 0x01000193) >>> 0
  let out = ""
  for (let i = 0; i < 6; i++) {
    out += ALPHA[h % ALPHA.length]
    h = Math.floor(h / ALPHA.length) ^ Math.imul(h, 2654435761) >>> 0
    h >>>= 0
  }
  return `LG-${out.slice(0, 3)}-${out.slice(3)}`
}

/** Store an export (account, period, hash of its entries, who, when) and return its verification code. */
export function recordExport(o: { accounts: string[]; period: string; format: ExportFormat; language: LedgerExport["language"]; pages?: number }) {
  const s = read()
  const at = stampNow()
  const by = currentUser()
  const hash = ledgerHash(entriesOf(s), o.accounts, o.period)
  let code = codeFrom(`${o.accounts.join(",")}|${o.period}|${hash}|${by}|${at}|${s.exports.length}`)
  while (code === SEED_EXPORT.code || s.exports.some((x) => x.code === code)) code = codeFrom(code + "!")
  const x: LedgerExport = { ...o, code, hash, by, at }
  store.commit({ ...s, exports: [x, ...s.exports] })
  audit(`Exported the general ledger (${o.accounts.join(", ")} · ${o.period} · ${o.format.toUpperCase()}) · ${code}`, `صدّر دفتر الأستاذ (${o.accounts.join("، ")} · ${o.period} · ${o.format.toUpperCase()}) · ${code}`, "export")
  return x
}

/** The seeded export (the Figma print's LG-7K4-Q2M), hashed against the seed. */
let seedExport: LedgerExport | null = null
const seededExport = () => (seedExport ??= { ...SEED_EXPORT, hash: ledgerHash(SEED_ENTRIES, SEED_EXPORT.accounts, SEED_EXPORT.period) })
export const allExports = (s: State) => [...s.exports, seededExport()]

export type VerifyResult = { found: false } | { found: true; x: LedgerExport; matches: boolean }
/** Verify a printed copy: find the code; the copy is genuine and current when the entries still hash the same. */
export function verifyCode(code: string): VerifyResult {
  const c = code.trim().toUpperCase().replace(/\s+/g, "")
  const s = read()
  const x = allExports(s).find((e) => e.code === c)
  if (!x) return { found: false }
  return { found: true, x, matches: ledgerHash(entriesOf(s), x.accounts, x.period) === x.hash }
}
export const useAllExports = () => store.useSlice(allExports)

/* ------------------------------------------------------------------ audit */

function audit(en: string, ar: string, kind: "settings" | "export" = "settings") {
  try {
    writeAudit({ kind, what: { en, ar }, where: "treasury" })
  } catch {}
}

export type { EntryStatus }
