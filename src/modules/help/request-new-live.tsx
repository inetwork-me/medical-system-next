"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useLocale, useTranslations } from "next-intl"

import { Link, useRouter } from "@/i18n/navigation"
import { ApiError, getSupportOptions, sendSupportRequest, suggestHelp, type ApiSupportPriority, type ApiSupportSend, type ApiSupportSuggestion, type ApiSupportType } from "@/lib/api"
import { lastSeen } from "@/lib/last-seen"
import { bi } from "@/lib/mock/bi"
import { holdsPermission } from "@/lib/permissions"
import { useRequestKey } from "@/lib/request-key"
import { PageTitle } from "@/components/shell/page-title"
import { MobileActionBar, PageContainer, PageHeader } from "@/components/shell/page"
import { useSampleData } from "@/components/shell/session"
import { UnavailableTip } from "@/components/shell/unavailable-tip"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { RadioOption } from "@/components/ds/radio-option"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { RadioGroup } from "@/components/ui/radio-group"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { isHelpLive } from "./help-access"
import { HelpLoadFailed, both, useHelpRead } from "./live"
import { Card, HELP_HREF, KvRows, MobilePageBar, Note, REQUESTS_HREF, articleHref, guideHref, requestHref } from "./parts"
import { NewRequestPage } from "./requests"
import { useSupportText } from "./support"
import { Check, NotPatientCheck, PictureCheckDialog, SUPPORT_ACCEPT, useNotPatient, useSupportFile } from "./support-form"

const TYPES: ApiSupportType[] = ["problem", "howto", "idea"]
const PRIORITIES: ApiSupportPriority[] = ["low", "normal", "high", "urgent"]
const TYPING_MS = 250
const ALL = "all"

const plain = (key: string) => key.replace(/[_-]/g, "").toLowerCase()

/** "Chrome on Windows": the name of the browser and the system, no version and no serial. */
function browserName(): string {
  const ua = navigator.userAgent
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\/|FxiOS/.test(ua) ? "Firefox" : /Chrome\/|CriOS/.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser"
  const system = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "macOS" : /CrOS/.test(ua) ? "ChromeOS" : /Linux/.test(ua) ? "Linux" : null
  return system ? `${browser} on ${system}` : browser
}

const never = () => () => undefined

/** Up to three articles and guides for the words of the subject. What is typed is not kept anywhere. */
function useSuggestions(subject: string): ApiSupportSuggestion[] {
  const [found, setFound] = React.useState<ApiSupportSuggestion[]>([])
  const text = subject.trim()
  React.useEffect(() => {
    const abort = new AbortController()
    const wait = window.setTimeout(() => {
      if (text.length < 4) return setFound([])
      suggestHelp(text, abort.signal).then(
        (r) => !abort.signal.aborted && setFound(r.data),
        () => !abort.signal.aborted && setFound([])
      )
    }, TYPING_MS)
    return () => {
      window.clearTimeout(wait)
      abort.abort()
    }
  }, [text])
  return found
}

/** One article or guide. A page that does not run yet is not a link (D49). */
function Suggestion({ row }: { row: ApiSupportSuggestion }) {
  const locale = useLocale()
  const t = useTranslations("help")
  const tav = useTranslations("common.availability")
  const guide = row.kind === "guide"
  const live = isHelpLive(guide ? "/help/guides/guide" : "/help/articles")
  const title = bi(both(row.title_en, row.title_ar), locale)
  const under = guide ? t("search.kind.guide") : row.minutes === null ? "" : t("mins", { n: row.minutes })
  if (!live) {
    return (
      <div className="flex flex-col gap-0.5 py-2.5">
        <span className="text-sm text-foreground">{title}</span>
        <span className="text-xs text-muted-foreground">
          {under} · {tav("notAvailable")}
        </span>
      </div>
    )
  }
  return (
    <Link href={guide ? guideHref(row.key) : articleHref(row.key)} className="flex flex-col gap-0.5 py-2.5 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
      <span className="text-sm text-primary">{title}</span>
      <span className="text-xs text-muted-foreground">{under}</span>
    </Link>
  )
}

/** New support request on a real session (HLP-09). */
export function LiveNewRequestPage() {
  const t = useTranslations("help.newRequest")
  const tw = useTranslations("help.new")
  const tr = useTranslations("help.request")
  const ta = useTranslations("help.actions")
  const tt = useTranslations("help.toast")
  const tp = useTranslations("help.priority")
  const tl = useTranslations("help.load")
  const tn = useTranslations("shell.nav")
  const tg = useTranslations("help.tabs")
  const tav = useTranslations("common.availability")
  const locale = useLocale()
  const { area: areaName, page: pageName, replyTime, dayTime } = useSupportText()
  const router = useRouter()
  const params = useSearchParams()
  const keyOf = useRequestKey()
  const article = params.get("article")
  const guide = params.get("guide")
  const follows = params.get("follows")
  const options = useHelpRead(`options:${article ?? ""}:${guide ?? ""}:${follows ?? ""}`, (_, signal) => getSupportOptions({ article, guide: article ? null : guide, follows }, signal).then((r) => r.data))
  const o = options.data
  // Read once: moving to Help does not change them, and the person sees exactly what would go.
  const [seen] = React.useState(lastSeen)
  const browser = React.useSyncExternalStore(never, browserName, () => "")

  const asked = params.get("type") as ApiSupportType | null
  const [f, setF] = React.useState({
    type: asked && TYPES.includes(asked) ? asked : ("problem" as ApiSupportType),
    area: null as string | null,
    branch: null as string | null,
    subject: "",
    details: "",
    priority: "normal" as ApiSupportPriority,
    tech: true,
    clean: false,
    source: true,
    follow: true,
  })
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }))
  const [tried, setTried] = React.useState(false)
  const [sending, setSending] = React.useState(false)
  const upload = useSupportFile()
  const subjectGuess = useNotPatient(f.subject)
  const detailsGuess = useNotPatient(f.details)
  const suggestions = useSuggestions(f.subject)

  // Where the person came from: the page's own link, or the last page they were on.
  const from = params.get("area") ?? o?.follows?.area ?? seen.page?.split("/")[0] ?? ""
  const area = f.area ?? o?.areas.find((a) => plain(a) === plain(from)) ?? o?.areas[0] ?? ""
  const branch = f.branch ?? (o ? String(o.branch_id) : "")
  const idea = f.type === "idea"
  const source = f.source ? (o?.source ?? null) : null
  const old = f.follow ? (o?.follows?.number ?? null) : null
  const branchName = o?.branches.find((x) => x.id === o.branch_id)
  const errs = {
    subject: subjectGuess.blocks ? tw("looksLike") : tried && f.subject.trim().length < 5 ? t("errSubject") : undefined,
    details: detailsGuess.blocks ? tw("looksLike") : tried && !idea && f.details.trim().length < 10 ? t("errDetails") : undefined,
  }
  const invalid = f.subject.trim().length < 5 || (!idea && f.details.trim().length < 10) || subjectGuess.blocks || detailsGuess.blocks || !f.clean || !area || upload.checking
  const closed = !!o && o.closed !== null

  const send = async () => {
    setTried(true)
    if (!o || closed || invalid || sending || upload.busy) return
    const body: Omit<ApiSupportSend, "request_key"> = {
      type: f.type,
      area,
      branch_id: branch === ALL ? null : Number(branch),
      subject: f.subject.trim(),
      details: f.details.trim() || null,
      priority: idea ? null : f.priority,
      article: source?.kind === "article" ? source.key : null,
      guide: source?.kind === "guide" ? Number(source.key) : null,
      follows: old,
      notice: true,
      notice_version: o.notice_version,
      not_patient: { subject: subjectGuess.confirmed, details: detailsGuess.confirmed },
      file_id: upload.file?.id ?? null,
      file_checked: upload.file !== null,
      technical: f.tech ? { browser, page: seen.page, error_code: seen.error?.code ?? null, error_at: seen.error?.at ?? null } : null,
    }
    setSending(true)
    try {
      const { number } = (await sendSupportRequest({ ...body, request_key: keyOf(body) })).data
      const time = idea ? null : (o.reply_times?.[f.priority] ?? null)
      toast.success(tt("requestSent", { id: `⁦${number}⁩` }), time ? { description: tt("requestSentText", { target: replyTime(time, false) }) } : undefined)
      router.push(requestHref(number))
    } catch (e) {
      setSending(false)
      const why = e instanceof ApiError ? e.reason : undefined
      if (why === "file_gone") return upload.gone()
      if (why?.startsWith("sending_")) return options.reload()
      if (e instanceof ApiError && e.status === 429) return void toast.warning(tw("tooMany"))
      toast.error(tw("sendFailed"), { description: tl("errorText"), retry: () => void send() })
    }
  }

  const sendButton = (
    <Button onClick={() => void send()} disabled={closed || !o || sending || upload.busy}>
      <Icon name="send-2" size={18} />
      {ta("sendRequest")}
    </Button>
  )
  const actions = (
    <>
      <Button variant="outline" asChild>
        <Link href={REQUESTS_HREF}>{ta("cancel")}</Link>
      </Button>
      {closed ? <UnavailableTip>{sendButton}</UnavailableTip> : sendButton}
    </>
  )
  const times = o?.reply_times
  const timeRows = times ? (["urgent", "high", "normal", "low"] as const).flatMap((p) => (times[p] ? [[p === "low" ? t("lowIdeas") : tp(p), replyTime(times[p]!, true)] as [string, string]] : [])) : []

  return (
    <>
      <PageTitle title={t("title")} crumbs={[{ label: tn("help"), href: HELP_HREF }, { label: tg("requests"), href: REQUESTS_HREF }]} back={REQUESTS_HREF} />
      <MobilePageBar back={REQUESTS_HREF} title={t("title")} />
      <PageContainer className="max-md:pb-24">
        <PageHeader className="max-md:hidden" actions={actions} />
        {options.state === "error" && <HelpLoadFailed onRetry={options.reload} />}
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6">
          <section className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 md:p-6">
            {closed && (
              <Note tone="warning">
                {tav("notAvailable")}
                {o.closed === "not_agreed" && <> · {tw("notAgreed")}</>}
              </Note>
            )}
            <Field label={t("type")} required>
              {() => (
                <RadioGroup value={f.type} onValueChange={(v) => set({ type: v as ApiSupportType })} aria-label={t("type")} className="grid gap-2 sm:grid-cols-3">
                  {TYPES.map((x) => (
                    <RadioOption key={x} value={x} title={t(`types.${x}`)} />
                  ))}
                </RadioGroup>
              )}
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("where")} required>
                {(c) => (
                  <Select value={area} onValueChange={(v) => set({ area: v })} disabled={!o}>
                    <SelectTrigger {...c} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {o?.areas.map((a) => (
                        <SelectItem key={a} value={a}>
                          {areaName(a)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </Field>
              <Field label={t("branch")}>
                {(c) => (
                  <Select value={branch} onValueChange={(v) => set({ branch: v })} disabled={!o}>
                    <SelectTrigger {...c} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {o?.all_branches && <SelectItem value={ALL}>{t("allBranches")}</SelectItem>}
                      {o?.branches.map((x) => (
                        <SelectItem key={x.id} value={String(x.id)}>
                          {bi(both(x.name_en, x.name_ar), locale)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </Field>
            </div>
            {source && (
              <div className="flex items-center gap-2 rounded-[10px] border p-2 ps-3">
                <Icon name="document-text" size={16} className="shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate text-sm text-foreground">{tw(source.kind === "guide" ? "fromGuide" : "fromArticle", { title: bi(both(source.title_en, source.title_ar), locale) })}</span>
                <Button variant="ghost" size="sm" onClick={() => set({ source: false })}>
                  {tw("removeSource")}
                </Button>
              </div>
            )}
            {old && (
              <div className="flex items-center gap-2 rounded-[10px] border p-2 ps-3">
                <Icon name="message-question" size={16} className="shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate text-sm text-foreground">{tr("follow", { number: `⁦${old}⁩` })}</span>
                <Button variant="ghost" size="sm" onClick={() => set({ follow: false })}>
                  {tw("removeSource")}
                </Button>
              </div>
            )}
            <Note tone="warning">{tw("notice")}</Note>
            <Field label={t("subject")} required error={errs.subject}>
              <Input value={f.subject} maxLength={200} onChange={(e) => set({ subject: e.target.value })} placeholder={t("subjectPh")} />
            </Field>
            <NotPatientCheck guess={subjectGuess} />
            <Field label={t("details")} required={!idea} error={errs.details}>
              <Textarea value={f.details} maxLength={5000} onChange={(e) => set({ details: e.target.value })} rows={4} placeholder={t("detailsPh")} />
            </Field>
            <NotPatientCheck guess={detailsGuess} />
            {!idea && (
              <Field label={t("urgency")} required helper={t("urgentHint")}>
                {() => (
                  <RadioGroup value={f.priority} onValueChange={(v) => set({ priority: v as ApiSupportPriority })} aria-label={t("urgency")} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {PRIORITIES.map((p) => (
                      <RadioOption key={p} value={p} title={tp(p)} />
                    ))}
                  </RadioGroup>
                )}
              </Field>
            )}
            {holdsPermission("help.requests.attach") && (
              <div className="flex flex-col gap-2">
                <label
                  className="flex cursor-pointer flex-col items-center gap-1 rounded-[10px] border border-dashed p-5 text-center focus-within:ring-[3px] focus-within:ring-ring/50 hover:bg-muted/40"
                  aria-busy={upload.busy}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault()
                    void upload.pick(e.dataTransfer.files[0])
                  }}
                >
                  <Icon name="gallery" size={22} className="text-muted-foreground" />
                  <span className="text-sm text-foreground">{upload.busy ? tw("uploading", { n: upload.sent }) : (upload.file?.name ?? t("drop"))}</span>
                  <span className="text-xs text-muted-foreground">{t("dropHint")}</span>
                  <input
                    type="file"
                    accept={SUPPORT_ACCEPT}
                    disabled={upload.busy}
                    className="sr-only"
                    onChange={(e) => {
                      void upload.pick(e.target.files?.[0])
                      e.target.value = ""
                    }}
                  />
                </label>
                {upload.file && (
                  <Button variant="ghost" size="sm" className="self-start" onClick={upload.remove}>
                    {tw("removeFile")}
                  </Button>
                )}
                {upload.error && <Note tone="destructive">{upload.error}</Note>}
              </div>
            )}
            <div className="flex flex-col gap-1.5">
              <Check checked={f.clean} onChange={(v) => set({ clean: v })}>
                {tw("tick")}
              </Check>
              {tried && !f.clean && (
                <p role="alert" className="text-xs text-destructive">
                  {tw("errTick")}
                </p>
              )}
            </div>
            <Check checked={f.tech} onChange={(v) => set({ tech: v })}>
              {t("tech")}
            </Check>
            {f.tech && (
              <div className="flex flex-col gap-1.5 rounded-[10px] bg-muted p-3 text-xs text-muted-foreground">
                <span className="font-medium text-foreground">{tw("details")}</span>
                <span>{o?.release ? tr("release", { v: `⁦${o.release}⁩`, browser }) : browser}</span>
                {seen.page && <span>{tr("screen", { screen: pageName(seen.page) })}</span>}
                {branchName && <span>{tw("branchLine", { branch: bi(both(branchName.name_en, branchName.name_ar), locale) })}</span>}
                {seen.error && <span>{tr("lastError", { error: `${seen.error.code === "network" ? tw("noConnection") : `⁦${seen.error.code}⁩`} · ${dayTime(seen.error.at)}` })}</span>}
              </div>
            )}
            <div className="flex flex-col gap-1">
              <Check checked={false} onChange={() => undefined} disabled>
                {t("email")}
              </Check>
              <p className="text-xs text-muted-foreground">
                {tav("thirdParty")} · {tw("whereReplies")}
              </p>
            </div>
            {tried && invalid && <Note tone="destructive">{t("errFix")}</Note>}
          </section>
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            <Card title={t("might")} description={t("mightSub")}>
              {suggestions.length ? (
                <ul className="flex flex-col">
                  {suggestions.map((a) => (
                    <li key={`${a.kind}:${a.key}`} className="border-b last:border-b-0">
                      <Suggestion row={a} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-foreground">{t("mightEmpty")}</p>
              )}
            </Card>
            {timeRows.length > 0 && (
              <Card title={t("when")} description={t("whenSub")}>
                <KvRows rows={timeRows} />
              </Card>
            )}
          </div>
        </div>
      </PageContainer>
      <MobileActionBar>{actions}</MobileActionBar>
      <PictureCheckDialog upload={upload} />
    </>
  )
}

/** The API on a real session, the sample content in the sample build. */
export function NewRequestRoute() {
  return useSampleData() ? <NewRequestPage /> : <LiveNewRequestPage />
}
