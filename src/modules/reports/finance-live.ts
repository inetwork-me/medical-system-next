"use client"

import * as React from "react"

import { REQUESTS } from "@/modules/treasury/checks-data"
import { useRequests } from "@/modules/treasury/checks-store"
import { person } from "@/modules/treasury/data"
import { useCollected, useMoves, useShifts } from "@/modules/treasury/store"
import type { ReportRow, SavedReport } from "./library"

/**
 * v12.1 · the finance reports read the day's figures stored with them, plus what this session did: payments posted into
 * a shift (Billing and Sales store the cashier and the shift), discounts approved, receipts cancelled and copies printed
 * (the Treasury request log). With Treasury hidden for the branch nothing posts, so the stored figures stand.
 */

const SEED_APPROVED = new Set(REQUESTS.filter((r) => r.status === "approved").map((r) => r.id))
const SEED_CANCEL_WAITING = REQUESTS.filter((r) => r.type === "cancelReceipt" && r.status === "waiting").length
const SEED_CANCELLED = REQUESTS.filter((r) => r.type === "cancelReceipt" && r.status === "approved").length
const SEED_REPRINTS = REQUESTS.filter((r) => r.type === "reprint").length

const round2 = (n: number) => Math.round(n * 100) / 100

function addTo(rows: ReportRow[], key: string, label: ReportRow["label"], amount: number, count = 1): ReportRow[] {
  if (!amount && !count) return rows
  const i = rows.findIndex((r) => r.key === key)
  if (i < 0) return [...rows, { key, label, now: round2(amount), before: 0, count }]
  return rows.map((r, j) => (j === i ? { ...r, now: round2(r.now + amount), count: (r.count ?? 0) + count } : r))
}

/** The library with the live finance rows (memoised on the session state it reads). */
export function useFinanceLive(list: SavedReport[]): SavedReport[] {
  const moves = useMoves()
  const shifts = useShifts()
  const collected = useCollected()
  const requests = useRequests()
  return React.useMemo(() => {
    const cashierOfShift = new Map(shifts.map((s) => [s.id, s.cashier]))
    return list.map((r) => {
      switch (r.id) {
        case "branch-collections":
          return {
            ...r,
            rows: r.rows.map((x) => {
              const c = collected[x.key as keyof typeof collected]
              return c ? { ...x, now: c.amount, count: c.count } : x
            }),
          }
        case "sales-by-staff": {
          let rows = r.rows
          for (const m of moves) {
            const who = cashierOfShift.get(m.shift)
            if (who) rows = addTo(rows, who, person(who).name, m.amount)
          }
          return { ...r, rows: [...rows].sort((a, b) => b.now - a.now) }
        }
        case "discounts-given": {
          let rows = r.rows
          for (const q of requests)
            if (q.type === "discount" && q.status === "approved" && !SEED_APPROVED.has(q.id)) rows = addTo(rows, q.askedBy, person(q.askedBy).name, Math.abs(q.amount ?? 0))
          return { ...r, rows }
        }
        case "cancelled-reprinted": {
          const waiting = requests.filter((q) => q.type === "cancelReceipt" && q.status === "waiting").length
          const cancelled = requests.filter((q) => q.type === "cancelReceipt" && q.status === "approved").length
          const reprints = requests.filter((q) => q.type === "reprint").length
          return {
            ...r,
            rows: r.rows.map((x) =>
              x.key === "cancelAsked"
                ? { ...x, now: x.now + waiting - SEED_CANCEL_WAITING }
                : x.key === "cancelled"
                  ? { ...x, now: x.now + cancelled - SEED_CANCELLED }
                  : x.key === "reprinted"
                    ? { ...x, now: x.now + reprints - SEED_REPRINTS }
                    : x
            ),
          }
        }
        default:
          return r
      }
    })
  }, [list, moves, shifts, collected, requests])
}
