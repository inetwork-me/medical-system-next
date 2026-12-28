"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { getHelpArticle, readHelpArticle, saveHelpAnswer, type ApiHelpAnswer, type ApiHelpArticle, type ApiHelpReason } from "@/lib/api"
import { readOrgBranding } from "@/lib/org"
import { cn } from "@/lib/utils"
import { Unavailable } from "@/components/auth/parts"
import { liveFlow, startFlow } from "@/components/flows/flow-host"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { useSampleData } from "@/components/shell/session"
import { Field } from "@/components/ds/field"
import { Icon, type IconName } from "@/components/ds/icon"
import { RadioOption } from "@/components/ds/radio-option"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { RadioGroup } from "@/components/ui/radio-group"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { ArticlePage } from "./learn"
import { HelpLoadFailed, HelpMissing, both, useHelpRead } from "./live"
import { Card, Chip, HELP_HREF, Helpful, LinkRow, MobilePageBar, Note, articleHref, topicHref, useHelpText } from "./parts"
import { PICTURES } from "./pictures"

/* ------------------------------------------------------------------ What was missing? */

const REASONS: { value: ApiHelpReason; key: "mismatch" | "missing" | "hard" | "notWhat" }[] = [
  { value: "mismatch", key: "mismatch" },
  { value: "missing", key: "missing" },
  { value: "hard", key: "hard" },
  { value: "not_what", key: "notWhat" },
]

/** A reason is always chosen; the text is optional. A failed save keeps the dialog and what was typed. */
export function MissingDialog({
  answer,
  title,
  note,
  save,
  onSaved,
  onOpenChange,
}: {
  answer: ApiHelpAnswer | null
  title: string
  /** Who reads the answer; our own team when left out. */
  note?: string
  save: (answer: { helpful: false; reason: ApiHelpReason; comment: string | null }) => Promise<ApiHelpAnswer>
  onSaved: (a: ApiHelpAnswer) => void
  onOpenChange: (open: boolean) => void
}) {
  const t = useTranslations("help.dialog.feedback")
  const ta = useTranslations("help.actions")
  const [reason, setReason] = React.useState<ApiHelpReason>(answer?.reason ?? "mismatch")
  const [comment, setComment] = React.useState(answer?.comment ?? "")
  const [state, setState] = React.useState<"idle" | "saving" | "failed">("idle")
  const send = async () => {
    setState("saving")
    try {
      onSaved(await save({ helpful: false, reason, comment: comment.trim() || null }))
    } catch {
      setState("failed")
    }
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      icon="message-question"
      title={t("title")}
      description={title}
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {ta("cancel")}
        </Button>
      }
      primary={
        <Button loading={state === "saving"} onClick={send}>
          {t("send")}
        </Button>
      }
    >
      {state === "failed" && <Note tone="destructive">{t("failed")}</Note>}
      <RadioGroup value={reason} onValueChange={(v) => setReason(v as ApiHelpReason)} aria-label={t("title")} className="grid gap-2 sm:grid-cols-2">
        {REASONS.map((r) => (
          <RadioOption key={r.value} value={r.value} title={t(r.key)} />
        ))}
      </RadioGroup>
      <Field label={t("comment")} helper={t("noPatient")}>
        <Textarea value={comment} onChange={(e) => setComment(e.target.value)} placeholder={t("placeholder")} rows={3} maxLength={1000} />
      </Field>
      <Note>{note ?? t("note")}</Note>
    </ResponsiveDialog>
  )
}

/* ------------------------------------------------------------------ paper */

/** The article on paper: title, date and steps, without the app around it (D33). It is in the page only while the print window is open. */
function ArticlePaper({ a, onDone }: { a: ApiHelpArticle; onDone: () => void }) {
  const t = useTranslations("help.article")
  const { b, date } = useHelpText()
  const done = React.useEffectEvent(onDone)
  React.useEffect(() => {
    const after = () => done()
    window.addEventListener("afterprint", after, { once: true })
    const timer = window.setTimeout(() => window.print(), 100)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener("afterprint", after)
    }
  }, [])
  return createPortal(
    <div data-help-article className="hidden bg-white text-sm text-black print:block">
      <h1 className="text-2xl font-semibold">{b(both(a.title_en, a.title_ar))}</h1>
      <p className="pb-4 text-xs">{t("updated", { date: date(a.changed_on, true) })}</p>
      <p className="pb-4">{b(both(a.summary_en, a.summary_ar))}</p>
      {a.before.length > 0 && (
        <>
          <h2 className="pb-1 font-semibold">{t("before")}</h2>
          <ul className="list-disc ps-5 pb-4">
            {a.before.map((x, i) => (
              <li key={i}>{b(x)}</li>
            ))}
          </ul>
        </>
      )}
      <h2 className="pb-1 font-semibold">{t("steps")}</h2>
      <ol className="flex list-decimal flex-col gap-2 ps-5">
        {a.steps.map((s, i) => (
          <li key={i} className="break-inside-avoid">
            <p>{b(both(s.title_en, s.title_ar))}</p>
            {s.text_en && <p className="text-xs">{b(both(s.text_en, s.text_ar))}</p>}
          </li>
        ))}
      </ol>
      {a.tip_en && <p className="pt-4">{b(both(a.tip_en, a.tip_ar))}</p>}
    </div>,
    document.body
  )
}

/* ------------------------------------------------------------------ page */

function ArticleLoading() {
  return (
    <div role="status" aria-busy className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6">
      <div className="flex flex-col gap-5 rounded-xl border bg-card p-4 md:p-8">
        <Skeleton className="h-5 w-64 max-w-full" />
        <Skeleton className="h-8 w-80 max-w-full" />
        <Skeleton className="h-12 w-full" />
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
      <div className="flex flex-col gap-4 xl:gap-6">
        <Skeleton className="h-32 w-full rounded-xl" />
        <Skeleton className="h-32 w-full rounded-xl" />
      </div>
    </div>
  )
}

const SLUG = /^[a-z0-9-]{1,80}$/

/** Article on a real session (HLP-02): the text from the API, one changeable answer a reader, and one read counted after the page shows. */
export function LiveArticlePage() {
  const t = useTranslations("help.article")
  const tn = useTranslations("shell.nav")
  const slug = useSearchParams().get("slug")
  const read = useHelpRead(slug && SLUG.test(slug) ? slug : null, (s, signal) => getHelpArticle(s, signal).then((r) => r.data))
  const a = read.data
  const crumbs = [{ label: tn("help"), href: HELP_HREF }]
  if (a) return <Article key={a.slug} a={a} onAnswer={(my_answer) => read.set({ ...a, my_answer })} />
  const title = read.state === "missing" ? t("notFound") : tn("help")
  return (
    <>
      <PageTitle title={title} crumbs={crumbs} back={HELP_HREF} />
      <MobilePageBar back={HELP_HREF} title={title} />
      <PageContainer>
        {read.state === "loading" ? <ArticleLoading /> : read.state === "error" ? <HelpLoadFailed onRetry={read.reload} /> : <HelpMissing title={t("notFound")} description={t("notFoundText")} />}
      </PageContainer>
    </>
  )
}

function Article({ a, onAnswer }: { a: ApiHelpArticle; onAnswer: (answer: ApiHelpAnswer) => void }) {
  const t = useTranslations("help.article")
  const ta = useTranslations("help.actions")
  const tt = useTranslations("help.toast")
  const tp = useTranslations("help")
  const tpanel = useTranslations("help.panel")
  const tn = useTranslations("shell.nav")
  const tav = useTranslations("common.availability")
  const { b, date } = useHelpText()
  const [missing, setMissing] = React.useState(false)
  const [printing, setPrinting] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const counted = React.useRef(false)

  // One read for today, after the page is on the screen. It may fail: the page does not wait for it.
  React.useEffect(() => {
    if (counted.current) return
    counted.current = true
    readHelpArticle(a.slug).catch(() => {})
  }, [a.slug])

  const title = b(both(a.title_en, a.title_ar))
  const topic = b(both(a.topic.name_en, a.topic.name_ar))
  const back = topicHref(a.topic.key)
  const flow = a.flow ? liveFlow(a.flow) : undefined
  const Picture = a.picture ? PICTURES[a.picture.key] : undefined
  const toc = [a.before.length > 0 && ("before" as const), "steps" as const].filter((x) => x !== false)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      const name = readOrgBranding()?.short
      toast.info(tt("linkCopied"), { description: name && b(name) ? tt("linkCopiedText", { name: b(name) }) : undefined })
    } catch {
      toast.error(tt("linkFailed"), { retry: () => void copy() })
    }
  }
  const answered = (answer: ApiHelpAnswer, title: string, description: string) => {
    toast.success(a.my_answer ? tt("answerChanged") : title, a.my_answer ? undefined : { description })
    onAnswer(answer)
  }
  const yes = async () => {
    if (saving) return
    setSaving(true)
    try {
      const res = await saveHelpAnswer(a.slug, { helpful: true })
      answered(res.data, tt("thanks"), tt("thanksText"))
    } catch {
      toast.error(tt("answerFailed"), { retry: () => void yes() })
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <PageTitle title={title} crumbs={[{ label: tn("help"), href: HELP_HREF }, { label: topic, href: back }]} back={back} />
      <MobilePageBar
        back={back}
        title={title}
        items={[
          { key: "link", icon: "link-2", label: ta("copyLink"), onSelect: () => void copy() },
          { key: "pdf", icon: "document-download", label: ta("pdf"), onSelect: () => setPrinting(true) },
          { key: "ask", icon: "message-question", label: `${ta("ask")} · ${tav("notAvailable")}`, disabled: true },
        ]}
      />
      <PageContainer>
        <PageHeader
          className="max-md:hidden"
          actions={
            <>
              <Button variant="outline" onClick={copy}>
                <Icon name="link-2" size={18} />
                {ta("copyLink")}
              </Button>
              <Button variant="outline" onClick={() => setPrinting(true)}>
                <Icon name="document-download" size={18} />
                {ta("pdf")}
              </Button>
            </>
          }
        />
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6">
          <article className="flex min-w-0 flex-col gap-5 rounded-xl border bg-card p-4 md:p-8">
            <div className="flex flex-wrap gap-2">
              <Chip tone="accent" icon={a.topic.icon as IconName}>
                {topic}
              </Chip>
              <Chip icon="timer-1">{t("read", { n: a.minutes })}</Chip>
              <Chip>{t("updated", { date: date(a.changed_on) })}</Chip>
            </div>
            <h2 className="text-2xl font-semibold text-foreground">{title}</h2>
            <p className="text-base text-foreground">{b(both(a.summary_en, a.summary_ar))}</p>
            {a.before.length > 0 && (
              <section id="before" className="flex flex-col gap-2 rounded-[10px] bg-muted p-4">
                <h3 className="text-sm text-foreground">{t("before")}</h3>
                <ul className="flex flex-col gap-2">
                  {a.before.map((x, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-foreground">
                      <Icon name="tick-circle" size={18} className="shrink-0 text-success" />
                      {b(x)}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section id="steps" className="flex flex-col gap-4">
              <h3 className="text-lg font-semibold text-foreground">{t("steps")}</h3>
              <ol className="flex flex-col gap-5">
                {a.steps.map((st, i) => (
                  <li key={i} className="flex gap-3">
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground tabular-nums">{i + 1}</span>
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="text-sm text-foreground">{b(both(st.title_en, st.title_ar))}</span>
                      {st.text_en && <span className="text-sm text-muted-foreground">{b(both(st.text_en, st.text_ar))}</span>}
                      {Picture && a.picture?.after === i + 1 && (
                        <figure className="mt-2 flex flex-col gap-2">
                          <Picture button={t("shotButton")} />
                          <figcaption className="text-xs text-muted-foreground">{b(both(a.picture.caption_en, a.picture.caption_ar))}</figcaption>
                        </figure>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            </section>
            {a.tip_en && <Note tone="warning">{b(both(a.tip_en, a.tip_ar))}</Note>}
            <Helpful label={t("helpful")} answer={a.my_answer?.helpful} onYes={() => void yes()} onNo={() => setMissing(true)} />
          </article>
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            <Card title={t("onPage")} className="max-xl:hidden">
              <ul className="flex flex-col gap-1">
                {toc.map((k) => (
                  <li key={k}>
                    <a href={`#${k}`} className={cn("block border-s-2 py-1.5 ps-3 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", k === "steps" ? "border-primary text-primary" : "border-border text-muted-foreground hover:text-foreground")}>
                      {t(`toc.${k}`)}
                    </a>
                  </li>
                ))}
              </ul>
            </Card>
            {flow && (
              <Card title={tpanel("showMe")} description={tpanel("showMeSub")}>
                <Button onClick={() => startFlow(flow.id)}>
                  <Icon name="routing-2" size={18} />
                  {tpanel("showMeStart")}
                </Button>
              </Card>
            )}
            {a.related.length > 0 && (
              <Card title={t("related")}>
                <ul className="flex flex-col">
                  {a.related.map((r) => (
                    <LinkRow key={r.slug} href={articleHref(r.slug)} title={b(both(r.title_en, r.title_ar))} sub={tp("mins", { n: r.minutes })} />
                  ))}
                </ul>
              </Card>
            )}
            {/* Support requests are not on the API yet (HLP-09): the button says so. */}
            <Card title={t("stuck")} description={t("stuckSub")}>
              <Unavailable reason="notAvailable">
                <Button variant="outline" disabled className="w-full">
                  <Icon name="message-question" size={18} />
                  {ta("ask")}
                </Button>
              </Unavailable>
            </Card>
          </div>
        </div>
      </PageContainer>
      {missing && (
        <MissingDialog
          answer={a.my_answer}
          title={title}
          save={(answer) => saveHelpAnswer(a.slug, answer).then((r) => r.data)}
          onOpenChange={setMissing}
          onSaved={(answer) => {
            setMissing(false)
            answered(answer, tt("feedback"), tt("feedbackText"))
          }}
        />
      )}
      {printing && <ArticlePaper a={a} onDone={() => setPrinting(false)} />}
    </>
  )
}

/** The API on a real session, the sample content in the sample build. */
export function ArticleRoute() {
  return useSampleData() ? <ArticlePage /> : <LiveArticlePage />
}
