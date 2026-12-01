"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { Link, useRouter } from "@/i18n/navigation"
import { cn } from "@/lib/utils"
import { PageTitle, usePageTitle } from "@/components/shell/page-title"
import { MobileActionBar, PageContainer, PageHeader } from "@/components/shell/page"
import { Field } from "@/components/ds/field"
import { Icon } from "@/components/ds/icon"
import { RadioOption } from "@/components/ds/radio-option"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { RadioGroup } from "@/components/ui/radio-group"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { BRANCHES, BRANCH_NAME, type BranchId } from "@/modules/stock/data"
import { ARTICLES, AREAS, HELP_TODAY, REPLY_TARGET, REQUEST_FIGURES, type Priority, type ReqType, type SupportRequest } from "./data"
import { replyRequest, sendRequest, useRequest, useRequests } from "./store"
import { CloseRequestDialog } from "./dialogs"
import {
  Card,
  HELP_HREF,
  HelpFrame,
  KvRows,
  Latin,
  MiniStat,
  MobileList,
  MobilePageBar,
  MobileRow,
  NEW_REQUEST_HREF,
  Note,
  PriorityText,
  REQUESTS_HREF,
  ReqBadge,
  Table,
  TD,
  articleHref,
  num,
  requestHref,
  useHelpText,
} from "./parts"

type Filter = "open" | "waiting" | "solved" | "all"
const FIRST = 5

/* ================================================================== list */

/** Support requests: tiles · filters · table (request + SR id · opened by · priority · status · last update · Open). */
export function RequestsTab() {
  const t = useTranslations("help.requests")
  const ta = useTranslations("help.actions")
  const tt = useTranslations("help.toast")
  const tn = useTranslations("shell.nav")
  const tg = useTranslations("help.tabs")
  const { b, when, ar } = useHelpText()
  const all = useRequests()
  const [q, setQ] = React.useState("")
  const [filter, setFilter] = React.useState<Filter>("all")
  const [extra, setExtra] = React.useState(0)
  usePageTitle({ title: tg("requests"), crumbs: [{ label: tn("help"), href: HELP_HREF }] })
  const open = all.filter((r) => r.status !== "solved")
  const waiting = all.filter((r) => r.status === "waiting")
  const query = q.trim().toLowerCase()
  const rows = all.filter(
    (r) =>
      (filter === "all" || (filter === "open" ? r.status !== "solved" : filter === "waiting" ? r.status === "waiting" : r.status === "solved")) &&
      (!query || r.id.toLowerCase().includes(query) || r.subject.en.toLowerCase().includes(query) || r.subject.ar.includes(q.trim()))
  )
  const shown = Math.min(FIRST + extra, rows.length)
  const typeText = (r: SupportRequest) => (r.type === "idea" ? <span className="text-foreground">{t("idea")}</span> : <PriorityText p={r.priority} />)
  const more = () => {
    const n = Math.min(10, rows.length - shown)
    if (n <= 0) return
    setExtra((e) => e + 10)
    toast.info(tt("more", { n }), { description: tt("moreText") })
  }
  return (
    <HelpFrame
      actions={
        <Button asChild>
          <Link href={NEW_REQUEST_HREF}>
            <Icon name="add" size={18} />
            {ta("newRequest")}
          </Link>
        </Button>
      }
    >
      <Card title={t("title")} description={t("sub")}>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <MiniStat label={t("open")} value={num(open.length)} />
          <MiniStat label={t("waiting")} value={num(waiting.length)} caption={waiting[0] ? b(waiting[0].subject).split(" ").slice(0, 2).join(" ") : undefined} tone="warning" />
          <MiniStat label={t("firstReply")} value={ar ? REQUEST_FIGURES.firstReplyAr : REQUEST_FIGURES.firstReply} caption={t("avg")} />
          <MiniStat label={t("solved")} value={num(REQUEST_FIGURES.solvedThisMonth)} />
        </div>
        <div className="flex flex-col gap-2 xl:flex-row xl:items-center">
          <Input type="search" value={q} onChange={(e) => (setQ(e.target.value), setExtra(0))} placeholder={t("search")} aria-label={t("search")} startIcon={<Icon name="search-normal-1" size={16} />} className="xl:w-64" />
          <div className="-mx-1 overflow-x-auto px-1 xl:ms-auto">
            <Segmented
              size="sm"
              value={filter}
              onValueChange={(v) => (setFilter(v), setExtra(0))}
              aria-label={t("title")}
              className="*:h-6 max-xl:min-w-max"
              options={[
                { value: "open" as Filter, label: t("filterOpen", { n: open.length }) },
                { value: "waiting" as Filter, label: t("filterWaiting", { n: waiting.length }) },
                { value: "solved" as Filter, label: t("filterSolved") },
                { value: "all" as Filter, label: t("filterAll") },
              ]}
            />
          </div>
        </div>
        <Table head={[t("request"), t("openedBy"), t("priority"), t("status"), t("updated"), <span key="a" className="sr-only">{ta("open")}</span>]} cols={[undefined, "w-[16%]", "w-[10%]", "w-[15%]", "w-[11%]", "w-[88px]"]}>
          {rows.slice(0, shown).map((r) => (
            <tr key={r.id}>
              <td className={TD}>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="truncate text-sm text-foreground">{b(r.subject)}</span>
                  <span className="truncate text-xs text-muted-foreground">{ar ? <>{b(r.area).split(" › ")[0]} · <Latin>{r.id}</Latin></> : <><Latin>{r.id}</Latin> · {b(r.area).split(" › ")[0]}</>}</span>
                </div>
              </td>
              <td className={cn(TD, "truncate text-foreground")}>{b(r.openedBy)}</td>
              <td className={TD}>{typeText(r)}</td>
              <td className={TD}>
                <ReqBadge status={r.status} />
              </td>
              <td className={cn(TD, "truncate text-muted-foreground")}>{when(r.updated)}</td>
              <td className={cn(TD, "text-end")}>
                <Button variant="outline" size="sm" asChild>
                  <Link href={requestHref(r.id)}>{ta("open")}</Link>
                </Button>
              </td>
            </tr>
          ))}
        </Table>
        <MobileList>
          {rows.slice(0, shown).map((r) => (
            <MobileRow key={r.id} icon="message-question" title={b(r.subject)} sub={<>{when(r.updated)} · <Latin>{r.id}</Latin></>} badge={<ReqBadge status={r.status} />} href={requestHref(r.id)} label={r.id} />
          ))}
        </MobileList>
        <footer className="flex items-center gap-3">
          <span className="hidden flex-1 text-xs text-muted-foreground xl:block">{t("showing", { n: shown, total: rows.length })}</span>
          <Button variant="outline" size="sm" className="w-full xl:w-auto" onClick={more} disabled={shown >= rows.length}>
            <Icon name="add" size={16} />
            {ta("showMore")}
          </Button>
        </footer>
      </Card>
    </HelpFrame>
  )
}

/* ================================================================== thread */

/** Request thread: messages (support = accent bubble, staff = muted), system events centred, composer | details, reply time, shared with support. */
export function RequestPage() {
  const t = useTranslations("help.request")
  const ta = useTranslations("help.actions")
  const tt = useTranslations("help.toast")
  const tn = useTranslations("shell.nav")
  const tg = useTranslations("help.tabs")
  const tp = useTranslations("help.priority")
  const { b, stamp, date } = useHelpText()
  const id = useSearchParams().get("id") ?? ""
  const r = useRequest(id)
  const [text, setText] = React.useState("")
  const [files, setFiles] = React.useState<string[]>([])
  const [closing, setClosing] = React.useState(false)
  const [err, setErr] = React.useState(false)
  const fileRef = React.useRef<HTMLInputElement>(null)
  const crumbs = [
    { label: tn("help"), href: HELP_HREF },
    { label: tg("requests"), href: REQUESTS_HREF },
  ]
  if (!r) {
    return (
      <>
        <PageTitle title={t("notFound")} crumbs={crumbs} back={REQUESTS_HREF} />
        <PageContainer>
          <div className="rounded-xl border bg-card">
            <EmptyState icon="message-question" title={t("notFound")} description={t("notFoundText")} className="py-16" actions={<Button variant="outline" asChild><Link href={REQUESTS_HREF}>{tg("requests")}</Link></Button>} />
          </div>
        </PageContainer>
      </>
    )
  }
  const solved = r.status === "solved"
  const agent = r.assignee ? b(r.assignee).split(" ")[0] : t("support")
  const send = () => {
    if (!text.trim()) return setErr(true)
    replyRequest(r.id, text.trim(), files)
    setText("")
    setFiles([])
    setErr(false)
    toast.success(tt("reply"), { description: tt("replyText", { name: agent }) })
  }
  const [h, m] = (r.firstReply ?? "0:0").split(":")
  return (
    <>
      <PageTitle title={r.id} crumbs={crumbs} back={REQUESTS_HREF} />
      <MobilePageBar
        back={REQUESTS_HREF}
        title={<Latin>{r.id}</Latin>}
        items={[!solved && { key: "close", icon: "tick-circle" as const, label: ta("closeRequest"), onSelect: () => setClosing(true) }, { key: "new", icon: "add" as const, label: ta("newRequest"), href: NEW_REQUEST_HREF }].filter((x): x is Exclude<typeof x, false> => !!x)}
      />
      <PageContainer>
        {!solved && (
          <PageHeader
            className="max-md:hidden"
            actions={
              <Button variant="outline" onClick={() => setClosing(true)}>
                <Icon name="tick-circle" size={18} />
                {ta("closeRequest")}
              </Button>
            }
          />
        )}
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6">
          <section className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 md:p-6">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex h-5 items-center rounded-sm bg-secondary px-2 text-xs font-medium text-muted-foreground">
                <Latin>{r.id}</Latin>
              </span>
              <ReqBadge status={r.status} />
            </div>
            <h2 className="text-xl font-semibold text-foreground">{b(r.subject)}</h2>
            <ol className="flex flex-col gap-3">
              {r.messages.map((msg, i) =>
                msg.from === "system" ? (
                  <li key={i} className="flex items-center justify-center gap-1.5 py-1 text-xs text-muted-foreground">
                    <Icon name="info-circle" size={14} />
                    {b(msg.text)}
                  </li>
                ) : (
                  <li key={i} className="flex gap-3">
                    {msg.from === "support" ? (
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                        <Icon name="message-question" size={16} />
                      </span>
                    ) : (
                      <span dir="ltr" className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-medium text-primary">
                        {msg.initials}
                      </span>
                    )}
                    <div className={cn("flex min-w-0 flex-1 flex-col gap-1.5 rounded-[10px] p-3", msg.from === "support" ? "bg-accent" : "bg-muted")}>
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <span className="text-xs font-medium text-foreground">{msg.name && b(msg.name)}</span>
                        <span className="text-xs text-muted-foreground">{msg.role && b(msg.role)}</span>
                        <span className="ms-auto text-xs text-muted-foreground">{stamp(msg.at)}</span>
                      </div>
                      <p className="text-sm whitespace-pre-line text-foreground">{b(msg.text)}</p>
                      {!!msg.files?.length && (
                        <div className="flex flex-wrap gap-2">
                          {msg.files.map((f) => (
                            <span key={f} className="inline-flex h-6 items-center gap-1 rounded-md bg-card px-2 text-xs text-muted-foreground">
                              <Icon name="gallery" size={14} />
                              <Latin>{f}</Latin>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </li>
                )
              )}
            </ol>
            {!solved ? (
              <div className="flex flex-col gap-2">
                <div className={cn("flex items-end gap-2 rounded-[10px] border p-2", err && "border-destructive")}>
                  <Button variant="ghost" size="icon" aria-label={t("attach")} onClick={() => fileRef.current?.click()}>
                    <Icon name="attach-circle" size={20} />
                  </Button>
                  <input ref={fileRef} type="file" className="hidden" accept="image/*,.pdf" onChange={(e) => e.target.files?.[0] && setFiles((f) => [...f, e.target.files![0].name])} />
                  <Textarea value={text} onChange={(e) => (setText(e.target.value), setErr(false))} placeholder={t("reply")} aria-label={t("reply")} rows={1} className="min-h-9 flex-1 resize-none border-0 px-1 shadow-none focus-visible:ring-0" />
                  <Button onClick={send}>
                    <Icon name="send-2" size={18} />
                    {ta("send")}
                  </Button>
                </div>
                {files.length > 0 && <span className="text-xs text-muted-foreground">{files.join(", ")}</span>}
                {err && <Note tone="destructive">{t("errReply")}</Note>}
              </div>
            ) : (
              <Note>{t("closed")}</Note>
            )}
          </section>
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            <Card title={t("details")}>
              <KvRows
                rows={[
                  [t("priority"), <PriorityText key="p" p={r.priority} />],
                  [t("area"), b(r.area)],
                  [t("branch"), r.branch === "all" ? t("allBranches") : b(BRANCH_NAME[r.branch])],
                  [t("openedBy"), b(r.openedBy)],
                  [t("opened"), `${date(r.openedAt)} ${r.openedAt.slice(11, 16)}`],
                  ...(r.assignee ? [[t("with"), t("withText", { name: b(r.assignee) })] as [string, string]] : []),
                ]}
              />
            </Card>
            {r.firstReply && (
              <Card title={t("replyTime")}>
                <div className="flex items-start gap-3">
                  <Icon name="tick-circle" size={20} className="shrink-0 text-success" />
                  <div className="flex flex-col gap-0.5">
                    <span className="text-sm text-foreground">{t("firstReply", { h, m })}</span>
                    <span className="text-xs text-muted-foreground">{t("target", { p: tp(r.priority), target: b(REPLY_TARGET[r.priority]) })}</span>
                  </div>
                </div>
              </Card>
            )}
            {r.tech && (
              <Card title={t("shared")} description={t("sharedSub")}>
                <ul className="flex flex-col gap-2 text-xs text-muted-foreground">
                  <li className="flex items-center gap-2">
                    <Icon name="document-text" size={16} />
                    {t("screen", { screen: b(r.tech.screen) })}
                  </li>
                  <li className="flex items-center gap-2">
                    <Icon name="document-text" size={16} />
                    {t("release", { v: `⁦${r.tech.release}⁩`, browser: b(r.tech.browser) })}
                  </li>
                  {r.tech.lastError && (
                    <li className="flex items-center gap-2">
                      <Icon name="document-text" size={16} />
                      {t("lastError", { error: b(r.tech.lastError) })}
                    </li>
                  )}
                </ul>
              </Card>
            )}
          </div>
        </div>
      </PageContainer>
      {closing && <CloseRequestDialog request={r} onOpenChange={setClosing} />}
    </>
  )
}

/* ================================================================== new request */

const TYPES: ReqType[] = ["problem", "howto", "idea"]
const PRIORITIES: Priority[] = ["low", "normal", "high", "urgent"]

/** New request: type · where (pre-filled from the screen you came from) · branch · subject · details · urgency · screenshot · toggles | suggestions · reply times. */
export function NewRequestPage() {
  const t = useTranslations("help.newRequest")
  const ta = useTranslations("help.actions")
  const tt = useTranslations("help.toast")
  const tp = useTranslations("help.priority")
  const tn = useTranslations("shell.nav")
  const tg = useTranslations("help.tabs")
  const help = useTranslations("help")
  const { b } = useHelpText()
  const router = useRouter()
  const params = useSearchParams()
  const areaParam = params.get("area")
  const [f, setF] = React.useState({
    type: (params.get("type") as ReqType) || "problem",
    area: AREAS.some((a) => a.module === areaParam) ? areaParam! : "billing",
    branch: "all" as BranchId | "all",
    subject: "",
    details: "",
    priority: "normal" as Priority,
    tech: true,
    email: true,
  })
  const [file, setFile] = React.useState<string | null>(null)
  const [tried, setTried] = React.useState(false)
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }))
  const crumbs = [
    { label: tn("help"), href: HELP_HREF },
    { label: tg("requests"), href: REQUESTS_HREF },
  ]
  const errs = {
    subject: f.subject.trim().length < 5 ? t("errSubject") : undefined,
    details: f.type !== "idea" && f.details.trim().length < 10 ? t("errDetails") : undefined,
  }
  const invalid = Object.values(errs).some(Boolean)
  // These might answer it: articles matching the subject, live.
  const words = f.subject
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 3)
    .map((w) => w.slice(0, 5))
  const suggestions = words.length
    ? ARTICLES.map((a) => ({ a, score: words.filter((w) => `${a.title.en} ${a.summary.en} ${a.title.ar} ${a.summary.ar}`.toLowerCase().includes(w)).length }))
        .filter((x) => x.score > 0)
        .sort((x, y) => y.score - x.score)
        .slice(0, 3)
        .map((x) => x.a)
    : []
  const area = AREAS.find((a) => a.module === f.area)!
  const send = () => {
    setTried(true)
    if (invalid) return
    const at = `${HELP_TODAY}T${new Date().toTimeString().slice(0, 5)}`
    const id = sendRequest({
      subject: { en: f.subject.trim(), ar: f.subject.trim() },
      type: f.type,
      area: area.name,
      module: f.area,
      branch: f.branch,
      priority: f.type === "idea" ? "low" : f.priority,
      status: "inProgress",
      openedBy: { en: "Dr. Khaled Mansour", ar: "د. خالد منصور" },
      openedAt: at,
      updated: at,
      messages: [
        { from: "staff", name: { en: "Dr. Khaled Mansour", ar: "د. خالد منصور" }, role: { en: "Medical director · Al Noor", ar: "المدير الطبي · مجمع النور" }, initials: "KM", at, text: { en: f.details.trim() || f.subject.trim(), ar: f.details.trim() || f.subject.trim() }, files: file ? [file] : undefined },
        { from: "system", at, text: { en: `${tp(f.priority)} priority · first reply within ${REPLY_TARGET[f.priority].en.split(" · ")[0]}`, ar: `أولوية ${tp(f.priority)} · أول رد خلال ${REPLY_TARGET[f.priority].ar.split(" · ")[0]}` } },
      ],
      tech: f.tech ? { screen: area.name, release: "26.11.3", browser: { en: "Chrome on Windows", ar: "Chrome على Windows" } } : undefined,
    })
    toast.success(tt("requestSent", { id: `⁦${id}⁩` }), { description: tt("requestSentText", { target: b(REPLY_TARGET[f.priority]).split(" · ")[0] }) })
    router.push(requestHref(id))
  }
  const actions = (
    <>
      <Button variant="outline" asChild>
        <Link href={REQUESTS_HREF}>{ta("cancel")}</Link>
      </Button>
      <Button onClick={send}>
        <Icon name="send-2" size={18} />
        {ta("sendRequest")}
      </Button>
    </>
  )
  return (
    <>
      <PageTitle title={t("title")} crumbs={crumbs} back={REQUESTS_HREF} />
      <MobilePageBar back={REQUESTS_HREF} title={t("title")} />
      <PageContainer className="max-md:pb-24">
        <PageHeader className="max-md:hidden" actions={actions} />
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6">
          <section className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 md:p-6">
            <Field label={t("type")} required>
              {() => (
                <RadioGroup value={f.type} onValueChange={(v) => set({ type: v as ReqType })} aria-label={t("type")} className="grid gap-2 sm:grid-cols-3">
                  {TYPES.map((x) => (
                    <RadioOption key={x} value={x} title={t(`types.${x}`)} />
                  ))}
                </RadioGroup>
              )}
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("where")} required>
                {(c) => (
                  <Select value={f.area} onValueChange={(v) => set({ area: v })}>
                    <SelectTrigger {...c} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {AREAS.map((a) => (
                        <SelectItem key={a.module} value={a.module}>
                          {b(a.name)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </Field>
              <Field label={t("branch")}>
                {(c) => (
                  <Select value={f.branch} onValueChange={(v) => set({ branch: v as BranchId | "all" })}>
                    <SelectTrigger {...c} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">{t("allBranches")}</SelectItem>
                      {BRANCHES.map((br) => (
                        <SelectItem key={br} value={br}>
                          {b(BRANCH_NAME[br])}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </Field>
            </div>
            <Field label={t("subject")} required error={tried ? errs.subject : undefined}>
              <Input value={f.subject} onChange={(e) => set({ subject: e.target.value })} placeholder={t("subjectPh")} />
            </Field>
            <Field label={t("details")} required={f.type !== "idea"} error={tried ? errs.details : undefined}>
              <Textarea value={f.details} onChange={(e) => set({ details: e.target.value })} rows={4} placeholder={t("detailsPh")} />
            </Field>
            {f.type !== "idea" && (
              <Field label={t("urgency")} required helper={t("urgentHint")}>
                {() => (
                  <RadioGroup value={f.priority} onValueChange={(v) => set({ priority: v as Priority })} aria-label={t("urgency")} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {PRIORITIES.map((p) => (
                      <RadioOption key={p} value={p} title={tp(p)} />
                    ))}
                  </RadioGroup>
                )}
              </Field>
            )}
            <label className="flex cursor-pointer flex-col items-center gap-1 rounded-[10px] border border-dashed p-5 text-center hover:bg-muted/40">
              <Icon name="gallery" size={22} className="text-muted-foreground" />
              <span className="text-sm text-foreground">{file ?? t("drop")}</span>
              <span className="text-xs text-muted-foreground">{t("dropHint")}</span>
              <input type="file" accept="image/png,image/jpeg,application/pdf" className="sr-only" onChange={(e) => setFile(e.target.files?.[0]?.name ?? null)} />
            </label>
            <Check checked={f.tech} onChange={(v) => set({ tech: v })}>
              {t("tech")}
            </Check>
            <Check checked={f.email} onChange={(v) => set({ email: v })}>
              {t("email")}
            </Check>
            {tried && invalid && <Note tone="destructive">{t("errFix")}</Note>}
          </section>
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            <Card title={t("might")} description={t("mightSub")}>
              {suggestions.length ? (
                <ul className="flex flex-col">
                  {suggestions.map((a) => (
                    <li key={a.slug} className="border-b last:border-b-0">
                      <Link href={articleHref(a.slug)} className="flex flex-col gap-0.5 py-2.5 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                        <span className="text-sm text-primary">{b(a.title)}</span>
                        <span className="text-xs text-muted-foreground">{help("mins", { n: a.mins })}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-foreground">{t("mightEmpty")}</p>
              )}
            </Card>
            <Card title={t("when")} description={t("whenSub")}>
              <KvRows
                rows={[
                  [tp("urgent"), b(REPLY_TARGET.urgent)],
                  [tp("high"), b(REPLY_TARGET.high)],
                  [tp("normal"), b(REPLY_TARGET.normal)],
                  [t("lowIdeas"), b(REPLY_TARGET.low)],
                ]}
              />
            </Card>
          </div>
        </div>
      </PageContainer>
      <MobileActionBar>{actions}</MobileActionBar>
    </>
  )
}

function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  const id = React.useId()
  return (
    <div className="flex items-center gap-2">
      <Checkbox id={id} checked={checked} onCheckedChange={(v) => onChange(v === true)} />
      <Label htmlFor={id} className="text-sm font-normal">
        {children}
      </Label>
    </div>
  )
}
