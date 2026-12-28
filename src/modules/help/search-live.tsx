"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { Link } from "@/i18n/navigation"
import { ApiError, askForHelpGuide, searchHelp, type ApiHelpHit, type ApiHelpHitKind, type ApiHelpSearch } from "@/lib/api"
import { readOrgBranding, subscribeOrgBranding } from "@/lib/org"
import { holdsPermission } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import { PageContainer } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { useSampleData } from "@/components/shell/session"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { Segmented } from "@/components/ds/segmented"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { SearchPage } from "./learn"
import { HelpLoadFailed, both } from "./live"
import { Chip, HELP_HREF, KvRows, MobilePageBar, Note, articleHref, askHref, guideHref, requestHref, useHelpText } from "./parts"
import { setSearchWords, useSearchWords } from "./search-words"
import { useSupportText } from "./support"
import { LiveTopicsMenu, LiveTopicsStrip } from "./topic-live"

const TYPING_MS = 250
const KINDS: ApiHelpHitKind[] = ["article", "guide", "news", "request"]

/** Two letters or digits, as the server asks for. */
const longEnough = (q: string) => q.split(/[^\p{L}\p{N}]+/u).some((w) => [...w].length > 1)

/* ------------------------------------------------------------------ reading */

type View = { key: string; q: string; rows: ApiHelpHit[]; meta: ApiHelpSearch["meta"] }

/** Results of the words and the filter, ten at a time. What is on the screen stays until the next answer; an old answer never replaces a new one. */
function useResults(q: string, kind: ApiHelpHitKind | null, locale: string) {
  const [view, setView] = React.useState<View | null>(null)
  const [failed, setFailed] = React.useState<string | null>(null)
  const [adding, setAdding] = React.useState<"idle" | "loading" | "failed">("idle")
  const [tick, setTick] = React.useState(0)
  const ctl = React.useRef<AbortController | null>(null)
  const ready = longEnough(q)
  const key = JSON.stringify([q, kind, locale, tick])

  React.useEffect(() => {
    if (!ready) return
    const c = new AbortController()
    ctl.current = c
    searchHelp({ q, kind, locale, offset: 0 }, c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setView({ key, q, rows: res.data, meta: res.meta })
        setFailed(null)
        setAdding("idle")
      },
      () => !c.signal.aborted && setFailed(key)
    )
    return () => c.abort()
  }, [ready, q, kind, locale, key])

  const more = () => {
    const c = ctl.current
    if (!c || !view || view.key !== key || adding === "loading") return
    setAdding("loading")
    searchHelp({ q, kind, locale, offset: view.rows.length }, c.signal).then(
      (res) => {
        if (c.signal.aborted) return
        setView((v) => v && { ...v, meta: { ...res.meta, try: v.meta.try }, rows: [...v.rows, ...res.data.filter((r) => !v.rows.some((x) => x.kind === r.kind && x.key === r.key))] })
        setAdding("idle")
      },
      () => !c.signal.aborted && setAdding("failed")
    )
  }
  return {
    ready,
    view: ready ? view : null,
    failed: failed === key,
    busy: ready && view?.key !== key && failed !== key,
    adding,
    more,
    reload: () => setTick((n) => n + 1),
  }
}

/* ------------------------------------------------------------------ parts */

/** "Ask for a guide": goes to the people of the clinic who write guides (D461). */
function AskGuide({ topic, group, onOpenChange }: { topic: string; group: string; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("help.dialog.ask")
  const tt = useTranslations("help.toast")
  const ts = useTranslations("help.search")
  const ta = useTranslations("help.actions")
  const tl = useTranslations("help.load")
  const [f, setF] = React.useState({ topic: topic.slice(0, 160), why: "" })
  const [tried, setTried] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [failed, setFailed] = React.useState<"refused" | "failed" | null>(null)
  const errTopic = f.topic.trim() ? undefined : t("errTopic")
  const errWhy = f.why.trim() ? undefined : t("errWhy")
  const send = () => {
    setTried(true)
    if (errTopic || errWhy || busy) return
    setBusy(true)
    setFailed(null)
    askForHelpGuide({ topic: f.topic.trim(), reason: f.why.trim() }).then(
      () => {
        toast.success(tt("suggested"), { description: ts("asked") })
        onOpenChange(false)
      },
      (e: unknown) => {
        setBusy(false)
        setFailed(e instanceof ApiError && e.status === 403 ? "refused" : "failed")
      }
    )
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={(open) => !busy && onOpenChange(open)}
      icon="document-text"
      title={group ? t("titleOf", { name: group }) : t("titlePlain")}
      description={t("sub")}
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
          {ta("cancel")}
        </Button>
      }
      primary={
        <Button onClick={send} loading={busy}>
          {t("send")}
        </Button>
      }
    >
      <Field label={t("topic")} required error={tried ? errTopic : undefined}>
        <Input value={f.topic} maxLength={160} onChange={(e) => setF({ ...f, topic: e.target.value })} />
      </Field>
      <KvRows boxed rows={[[t("sendTo"), group ? t("adminsOf", { name: group }) : t("adminsPlain")]]} />
      <Field label={t("why")} required error={tried ? errWhy : undefined}>
        <Textarea value={f.why} maxLength={1000} onChange={(e) => setF({ ...f, why: e.target.value })} rows={3} placeholder={t("whyPlaceholder")} />
      </Field>
      {tried && (errTopic || errWhy) && <Note tone="destructive">{t("errFixBoth")}</Note>}
      {failed && <Note tone="destructive">{failed === "refused" ? t("refused") : `${t("failed")} ${tl("errorText")}`}</Note>}
    </ResponsiveDialog>
  )
}

function ResultsLoading() {
  return (
    <div role="status" aria-busy className="flex flex-col gap-4 rounded-xl border bg-card p-4 md:p-5">
      <Skeleton className="h-8 w-full max-w-110" />
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="flex flex-col gap-2 py-2">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-4 w-64" />
          <Skeleton className="h-3 w-full max-w-120" />
        </div>
      ))}
    </div>
  )
}

const TONE = { article: "accent", guide: "success", news: "info", request: "warning" } as const

function Hit({ hit, group }: { hit: ApiHelpHit; group: string }) {
  const t = useTranslations("help.search")
  const tk = useTranslations("help.search.kind")
  const { ar, b } = useHelpText()
  const text = b(both(hit.text_en ?? "", hit.text_ar))
  const path = ar ? hit.path_ar : hit.path_en
  const href = { article: articleHref, guide: guideHref, request: requestHref, news: () => "/help/whats-new" }[hit.kind](hit.key)
  const chip = hit.kind === "guide" ? (group ? tk("noorOf", { name: group }) : tk("noorPlain")) : hit.kind === "request" ? (hit.mine ? tk("request") : tk("requestOther")) : tk(hit.kind === "article" ? "guide" : "news")
  const where = {
    article: path.join(" › "),
    guide: group ? t("noorPathOf", { name: group, what: t("howTo") }) : t("noorPathPlain", { what: t("howTo") }),
    news: t("newsPath", { v: path[0] ?? "" }),
    request: t("requestPath", { id: `⁦${hit.key}⁩` }),
  }[hit.kind]
  return (
    <li className="border-b last:border-b-0">
      <Link href={href} className="flex flex-col gap-1 rounded-sm py-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <span className="flex flex-wrap items-center gap-2">
          <Chip tone={TONE[hit.kind]}>{chip}</Chip>
          <span className="text-xs text-muted-foreground">{where}</span>
        </span>
        <span dir="auto" className="text-sm text-primary">
          {b(both(hit.title_en, hit.title_ar)) || "—"}
        </span>
        {text && (
          <span dir="auto" className="text-xs text-muted-foreground">
            {text}
          </span>
        )}
      </Link>
    </li>
  )
}

/* ------------------------------------------------------------------ page */

/** Search on a real session (HLP-11): articles, the clinic's guides, releases and requests to support in one list from the server. */
export function LiveSearchPage() {
  const t = useTranslations("help.search")
  const ta = useTranslations("help.actions")
  const tn = useTranslations("shell.nav")
  const { b, locale } = useHelpText()
  const { replyTime } = useSupportText()
  const branding = React.useSyncExternalStore(subscribeOrgBranding, readOrgBranding, () => null)
  const group = branding ? b(branding.short) : ""
  const words = useSearchWords()
  // What is in the box while the address still has the older words.
  const [typed, setTyped] = React.useState<{ from: string; text: string } | null>(null)
  const text = typed && typed.from === words ? typed.text : words
  const [kind, setKind] = React.useState<ApiHelpHitKind | "all">("all")
  const [asking, setAsking] = React.useState(false)
  const { ready, view, failed, busy, adding, more, reload } = useResults(words.trim(), kind === "all" ? null : kind, locale)

  React.useEffect(() => {
    if (text === words) return
    const timer = window.setTimeout(() => setSearchWords(text), TYPING_MS)
    return () => window.clearTimeout(timer)
  }, [text, words])

  const counts = view?.meta.counts
  const options = [
    { value: "all" as const, label: t("filter.all", { n: counts?.all ?? 0 }) },
    ...KINDS.filter((k) => counts?.[k] !== undefined).map((k) => {
      const n = counts?.[k] ?? 0
      const label = k === "guide" ? (group ? t("filter.noorOf", { name: group, n }) : t("filter.noorPlain", { n })) : t(`filter.${k === "article" ? "guide" : k}`, { n })
      return { value: k, label }
    }),
  ]
  const reply = view?.meta.reply_time
  const support = !reply ? t("notWhatPlain") : reply.any_time || reply.unit === "working_days" ? t("notWhatIn", { time: replyTime(reply, false) }) : t("notWhatDays", { time: replyTime(reply, false) })
  const mayAsk = holdsPermission("help.requests.create")

  return (
    <>
      <PageTitle title={t("title")} crumbs={[{ label: tn("help"), href: HELP_HREF }]} back={HELP_HREF} />
      <MobilePageBar back={HELP_HREF} title={t("title")} />
      <PageContainer>
        <div className="flex gap-6">
          <LiveTopicsMenu active={null} />
          <div className="flex min-w-0 flex-1 flex-col gap-4">
            <form
              role="search"
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                if (text !== words) setSearchWords(text)
              }}
            >
              <Input
                type="search"
                value={text}
                maxLength={100}
                onChange={(e) => setTyped({ from: words, text: e.target.value })}
                placeholder={t("placeholder")}
                aria-label={t("label")}
                startIcon={<Icon name="search-normal-1" size={16} />}
                className="flex-1 bg-card"
              />
              <Button type="submit">{t("go")}</Button>
            </form>
            <LiveTopicsStrip />
            {!ready && <p className="text-sm text-muted-foreground">{t("short")}</p>}
            {failed && <HelpLoadFailed onRetry={reload} />}
            {busy && !view && <ResultsLoading />}
            {!failed && view && counts?.all === 0 && (
              <div aria-busy={busy} className={cn("flex flex-col items-center gap-4 rounded-xl border bg-card px-4 py-12 text-center", busy && "opacity-60")}>
                <span className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  <Icon name="search-normal-1" size={24} />
                </span>
                <h2 className="text-lg font-semibold break-words text-foreground">{t("none", { q: view.q })}</h2>
                <p className="max-w-110 text-sm text-muted-foreground">{t("noneNeutral")}</p>
                {view.meta.try.length > 0 && (
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <span className="text-xs text-muted-foreground">{t("try")}</span>
                    {view.meta.try.map((x) => (
                      <button key={x} type="button" onClick={() => setSearchWords(x)} className="rounded-full border px-2.5 py-0.5 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50">
                        {x}
                      </button>
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap justify-center gap-2">
                  {mayAsk && (
                    <Button asChild>
                      <Link href={askHref()}>{ta("ask")}</Link>
                    </Button>
                  )}
                  {holdsPermission("help.guides.view") && (
                    <Button variant="outline" onClick={() => setAsking(true)}>
                      {group ? ta("askGuideOf", { name: group }) : ta("askGuidePlain")}
                    </Button>
                  )}
                </div>
              </div>
            )}
            {!failed && view && counts && counts.all > 0 && (
              <section aria-busy={busy} className="flex flex-col gap-4 rounded-xl border bg-card p-4 md:p-5">
                <div className="-mx-1 overflow-x-auto px-1">
                  <Segmented size="sm" value={kind} onValueChange={setKind} aria-label={t("title")} className="*:h-6 max-md:min-w-max" options={options} />
                </div>
                <ul className={cn("flex flex-col", busy && "opacity-60")}>
                  {view.rows.map((h) => (
                    <Hit key={h.kind + h.key} hit={h} group={group} />
                  ))}
                </ul>
                {view.rows.length === 0 && <p className="text-sm text-muted-foreground">{t("noneHere")}</p>}
                {adding === "failed" && <Note tone="destructive">{t("moreFailed")}</Note>}
                {view.rows.length > 0 && (
                  <footer className="flex items-center gap-3">
                    <span className="flex-1 text-xs text-muted-foreground">{t("showing", { n: view.rows.length, total: view.meta.total })}</span>
                    {view.rows.length < view.meta.total && (
                      <Button variant="outline" size="sm" onClick={more} loading={adding === "loading"} disabled={busy}>
                        <Icon name="add" size={16} />
                        {ta("showMore")}
                      </Button>
                    )}
                  </footer>
                )}
                <div className="flex flex-wrap items-center gap-3 rounded-[10px] bg-muted p-3">
                  <span className="flex-1 text-sm text-foreground">{support}</span>
                  {mayAsk && (
                    <Button variant="outline" size="sm" asChild>
                      <Link href={askHref()}>{ta("ask")}</Link>
                    </Button>
                  )}
                </div>
              </section>
            )}
          </div>
        </div>
      </PageContainer>
      {asking && <AskGuide topic={view?.q ?? ""} group={group} onOpenChange={setAsking} />}
    </>
  )
}

/** The API on a real session, the sample content in the sample build. */
export function SearchRoute() {
  return useSampleData() ? <SearchPage /> : <LiveSearchPage />
}
