"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { putSavedReportShares, searchShareTargets, type ApiSavedReportPage, type ApiSavedText, type ApiShareTarget } from "@/lib/api"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Icon } from "@/components/ds/icon"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { SHARE_ROLES } from "./library"
import { SHARE_GROUPS, groupOfRole, shareInputs, type LiveShareLine } from "./saved-report-live"

const DEBOUNCE_MS = 200
type Person = { name: string; initials: string | null; role: ApiSavedText | null }
type Group = keyof typeof SHARE_GROUPS

/**
 * Overlay · Share the report on the real session (REP-07). The four groups are the design's fixed list, each with how many people of
 * the branch it lets open the report; people are searched on the server (staff of the report's branch). Share replaces the list in
 * one request; the server counts who can open it now, checks the branch and writes the audit entry.
 */
export function LiveShareDialog({ page, onOpenChange, onSaved }: { page: ApiSavedReportPage; onOpenChange: (open: boolean) => void; onSaved: () => void }) {
  const t = useTranslations("reports.share")
  const tl = useTranslations("reports.share.live")
  const ta = useTranslations("common.availability")
  const locale = useLocale()
  const b = (x: ApiSavedText) => (locale === "ar" ? x.ar : x.en)
  const r = page.report
  const owner = r.owner

  const [lines, setLines] = React.useState<LiveShareLine[]>(() => {
    const out: LiveShareLine[] = []
    for (const s of page.shares) {
      if (s.kind === "role") {
        const g = groupOfRole(s.target)
        if (g) out.push({ kind: "role", group: g, access: s.access })
      } else out.push({ kind: "person", id: s.target, access: s.access })
    }
    return out
  })
  const [people, setPeople] = React.useState<Record<string, Person>>(() =>
    Object.fromEntries(page.shares.filter((s) => s.kind === "person").map((s) => [s.target, { name: b(s.name), initials: s.initials, role: s.role }]))
  )
  const [query, setQuery] = React.useState("")
  const [hits, setHits] = React.useState<{ q: string; people: ApiShareTarget[] } | { q: string; failed: true } | null>(null)
  const [busy, setBusy] = React.useState(false)
  const id = React.useId()
  const q = query.trim()

  React.useEffect(() => {
    if (!q) return
    const ctl = new AbortController()
    const timer = setTimeout(() => {
      searchShareTargets(r.id, q, ctl.signal).then(
        (res) => setHits({ q, people: res.data.people }),
        (e) => {
          if (!(e instanceof DOMException && e.name === "AbortError")) setHits({ q, failed: true })
        }
      )
    }, DEBOUNCE_MS)
    return () => {
      clearTimeout(timer)
      ctl.abort()
    }
  }, [q, r.id])

  const hasRole = (g: Group) => lines.some((l) => l.kind === "role" && l.group === g)
  const hasPerson = (x: string) => lines.some((l) => l.kind === "person" && l.id === x)
  const low = q.toLowerCase()
  const roleHits = q ? SHARE_ROLES.filter((g) => g.id in SHARE_GROUPS && !hasRole(g.id as Group) && (g.name.en.toLowerCase().includes(low) || g.name.ar.includes(q))) : []
  const current = hits && hits.q === q ? hits : null
  const personHits = q && current && "people" in current ? current.people.filter((p) => !hasPerson(String(p.id))) : []
  const countOf = (g: Group) => page.share_roles[SHARE_GROUPS[g]] ?? 0

  const addRole = (g: Group) => {
    setLines((xs) => [...xs, { kind: "role", group: g, access: "view" }])
    setQuery("")
  }
  const addPerson = (p: ApiShareTarget) => {
    setPeople((m) => ({ ...m, [String(p.id)]: { name: p.name, initials: p.initials, role: p.role } }))
    setLines((xs) => [...xs, { kind: "person", id: String(p.id), access: "view" }])
    setQuery("")
  }

  const share = () => {
    if (busy) return
    setBusy(true)
    putSavedReportShares(r.id, shareInputs(lines, owner?.id ?? null)).then(
      (res) => {
        setBusy(false)
        onSaved()
        onOpenChange(false)
        toast.success(t("toast"), { description: t("toastText", { n: res.data.people }) })
      },
      () => {
        setBusy(false)
        toast.error(tl("failed"), { description: tl("failedText"), retry: share })
      }
    )
  }

  // The owner always edits; the design lists them after the roles.
  const roles = lines.filter((l) => l.kind === "role")
  const persons = lines.filter((l) => l.kind === "person" && (!owner || l.id !== String(owner.id)))
  const shown: (LiveShareLine | "owner")[] = [...roles, ...(owner ? (["owner"] as const) : []), ...persons]
  const setAccess = (line: LiveShareLine, access: "view" | "edit") => setLines((xs) => xs.map((x) => (x === line ? { ...x, access } : x)))

  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={t("text")}
      icon="share"
      width="sm:max-w-140"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={share} disabled={busy}>
          {t("share")}
        </Button>
      }
    >
      {/* The link "by email" needs mail, which is not connected yet. */}
      <p className="text-xs text-muted-foreground">{ta("thirdParty")}</p>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-q`} className="text-xs font-medium text-foreground">
          {t("add")}
        </label>
        <Input id={`${id}-q`} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("addPlaceholder")} startIcon={<Icon name="search-normal-1" size={18} />} />
        {(roleHits.length > 0 || personHits.length > 0) && (
          <ul className="flex flex-col rounded-lg border bg-card">
            {roleHits.map((g) => (
              <li key={g.id}>
                <button type="button" onClick={() => addRole(g.id as Group)} className="flex w-full items-center gap-2 px-3 py-2 text-start text-sm outline-none hover:bg-muted focus-visible:bg-muted">
                  <span className="flex-1 text-foreground">{b(g.name)}</span>
                  <span className="text-xs text-muted-foreground">{t("roleOf", { n: countOf(g.id as Group) })}</span>
                </button>
              </li>
            ))}
            {personHits.slice(0, 4).map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => addPerson(p)} className="flex w-full items-center gap-2 px-3 py-2 text-start text-sm outline-none hover:bg-muted focus-visible:bg-muted">
                  <span className="flex-1 text-foreground">{p.name}</span>
                  <span className="text-xs text-muted-foreground">{p.role ? b(p.role) : ""}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {q && current && "failed" in current && (
          <p role="alert" className="text-xs text-destructive">
            {tl("searchFailed")}
          </p>
        )}
        {q && current && "people" in current && roleHits.length === 0 && personHits.length === 0 && <p className="text-xs text-muted-foreground">{tl("noMatch")}</p>}
      </div>
      <ul className="flex flex-col rounded-lg border px-3" aria-label={t("listLabel")}>
        {shown.map((e) => {
          if (e === "owner") {
            return (
              <li key="owner" className="flex items-center gap-3 border-b py-2.5 last:border-b-0">
                <span aria-hidden dir="ltr" className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-xs text-accent-foreground">
                  {owner?.initials}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm text-foreground">{owner?.name}</span>
                  <span className="truncate text-xs text-muted-foreground">{t("owner", { role: owner?.role ? b(owner.role) : "" })}</span>
                </span>
                <span className="text-sm text-muted-foreground">{t("canEdit")}</span>
              </li>
            )
          }
          const group = e.kind === "role" ? SHARE_ROLES.find((g) => g.id === e.group) : undefined
          const person = e.kind === "person" ? people[e.id] : undefined
          const name = group ? b(group.name) : (person?.name ?? "")
          return (
            <li key={e.kind === "role" ? `role:${e.group}` : `person:${e.id}`} className="flex items-center gap-3 border-b py-2.5 last:border-b-0">
              <span aria-hidden dir="ltr" className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-xs text-accent-foreground">
                {group?.initials ?? person?.initials}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm text-foreground">{name}</span>
                <span className="truncate text-xs text-muted-foreground">{e.kind === "role" ? t("roleOf", { n: countOf(e.group) }) : person?.role ? b(person.role) : ""}</span>
              </span>
              <Select value={e.access} onValueChange={(v) => setAccess(e, v as "view" | "edit")}>
                <SelectTrigger className="h-8 w-auto border-0 shadow-none text-muted-foreground" aria-label={t("accessFor", { name })}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="view">{t("canView")}</SelectItem>
                  <SelectItem value="edit">{t("canEdit")}</SelectItem>
                </SelectContent>
              </Select>
              <Button variant="ghost" size="icon" className="size-8" onClick={() => setLines((xs) => xs.filter((x) => x !== e))} aria-label={t("remove", { name })}>
                <Icon name="close" size={18} />
              </Button>
            </li>
          )
        })}
      </ul>
      <label htmlFor={`${id}-b`} className="flex items-center gap-2 text-sm">
        <Checkbox id={`${id}-b`} checked disabled />
        {t("branches")}
      </label>
    </ResponsiveDialog>
  )
}
