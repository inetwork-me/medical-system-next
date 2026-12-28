"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { ApiError, confirmHelpGuide, createChatRoom, getHelpGuide, readHelpGuide, saveHelpGuideAnswer, type ApiHelpAnswer, type ApiHelpGuide } from "@/lib/api"
import { readOrgBranding } from "@/lib/org"
import { holdsPermission } from "@/lib/permissions"
import { Link, useRouter } from "@/i18n/navigation"
import { MobileActionBar, PageContainer, PageHeader } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { useSampleData } from "@/components/shell/session"
import { Icon } from "@/components/ds/icon"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { roomHref } from "@/modules/messages/href"
import { MissingDialog } from "./article-vote"
import { GuideBlocks } from "./guide-blocks"
import { GuidePage } from "./guides"
import { isHelpLive } from "./help-access"
import { HelpLoadFailed, both, useHelpRead } from "./live"
import { Card, Chip, GUIDES_HREF, GuideBadge, HELP_HREF, Helpful, KvRows, LinkRow, MobilePageBar, Note, articleHref, editHref, guideHref, useHelpText } from "./parts"

function GuideLoading() {
  return (
    <div role="status" aria-busy className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6">
      <div className="flex flex-col gap-5 rounded-xl border bg-card p-4 md:p-8">
        <Skeleton className="h-8 w-80 max-w-full" />
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-24 w-full" />
        ))}
      </div>
      <Skeleton className="h-44 w-full rounded-xl" />
    </div>
  )
}

/** Guide on a real session (HLP-06): the published version from the API. One that is not shared with the reader looks like one that does not exist. */
function LiveGuidePage() {
  const t = useTranslations("help.guide")
  const tn = useTranslations("shell.nav")
  const { guidesTitle } = useGroup()
  const id = useSearchParams().get("id")
  const read = useHelpRead(id && /^[1-9][0-9]{0,15}$/.test(id) ? id : null, (key, signal) => getHelpGuide(Number(key), signal).then((r) => r.data))
  if (read.data) return <Guide key={read.data.id} g={read.data} onChange={read.set} onReload={read.reload} />
  const title = read.state === "missing" ? t("notFound") : guidesTitle
  return (
    <>
      <PageTitle title={title} crumbs={[{ label: tn("help"), href: HELP_HREF }, { label: guidesTitle, href: GUIDES_HREF }]} back={GUIDES_HREF} />
      <MobilePageBar back={GUIDES_HREF} title={title} />
      <PageContainer>
        {read.state === "loading" ? (
          <GuideLoading />
        ) : read.state === "error" ? (
          <HelpLoadFailed onRetry={read.reload} />
        ) : (
          <div className="rounded-xl border bg-card">
            <EmptyState
              icon="buildings"
              title={t("notFound")}
              description={t("notFoundText")}
              className="py-16"
              actions={
                <Button variant="outline" asChild>
                  <Link href={GUIDES_HREF}>{guidesTitle}</Link>
                </Button>
              }
            />
          </div>
        )}
      </PageContainer>
    </>
  )
}

/** The signed-in group in the guide texts (D10); without its name the plain word stands. */
function useGroup() {
  const t = useTranslations("help.guide")
  const tg = useTranslations("help.tabs")
  const { b } = useHelpText()
  const brand = readOrgBranding()
  const group = brand ? b(brand.short) : ""
  return { group, guidesTitle: group ? tg("guidesOf", { name: group }) : tg("guidesPlain"), chip: group ? t("chipOf", { name: group }) : t("chipPlain") }
}

function Guide({ g, onChange, onReload }: { g: ApiHelpGuide; onChange: (g: ApiHelpGuide) => void; onReload: () => void }) {
  const t = useTranslations("help.guide")
  const ta = useTranslations("help.actions")
  const tt = useTranslations("help.toast")
  const tn = useTranslations("shell.nav")
  const tp = useTranslations("help")
  const tav = useTranslations("common.availability")
  const router = useRouter()
  const { b, date, ar, locale } = useHelpText()
  const { group, guidesTitle, chip } = useGroup()
  const [missing, setMissing] = React.useState(false)
  const [busy, setBusy] = React.useState<"vote" | "confirm" | "chat" | null>(null)
  const [confirmNote, setConfirmNote] = React.useState<"changed" | "failed" | null>(null)
  const counted = React.useRef(false)

  // One read for today, after the page is on the screen. It may fail: the page does not wait for it.
  React.useEffect(() => {
    if (counted.current) return
    counted.current = true
    readHelpGuide(g.id).catch(() => {})
  }, [g.id])

  const writes = holdsPermission("help.guides.edit")
  const name = (x: { name_en: string; name_ar: string | null }) => b(both(x.name_en, x.name_ar))
  const list = (names: string[]) => names.join(ar ? "، " : ", ")
  const where = g.branches.length === 0 ? t("allBranches") : list(g.branches.map(name))
  const owner = g.owner ? b(both(g.owner.name, g.owner.name_ar)) : null
  const first = owner?.replace(/^(Dr\. |د\. )/, "").split(" ")[0] ?? ""
  const text = { lang: g.language, dir: g.language === "ar" ? ("rtl" as const) : ("ltr" as const) }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      toast.info(tt("linkCopied"), { description: group ? tt("linkCopiedText", { name: group }) : undefined })
    } catch {
      toast.error(tt("linkFailed"), { retry: () => void copy() })
    }
  }
  const answered = (answer: ApiHelpAnswer, title: string, description?: string) => {
    toast.success(g.my_answer ? tt("answerChanged") : title, g.my_answer ? undefined : { description })
    onChange({ ...g, my_answer: answer })
  }
  const yes = async () => {
    if (busy) return
    setBusy("vote")
    try {
      const res = await saveHelpGuideAnswer(g.id, { helpful: true })
      answered(res.data, tt("thanks"))
    } catch {
      toast.error(tt("answerFailed"), { retry: () => void yes() })
    }
    setBusy(null)
  }
  const confirm = async () => {
    setBusy("confirm")
    setConfirmNote(null)
    try {
      const res = await confirmHelpGuide(g.id, g.version)
      onChange({ ...g, confirmed_at: res.data.confirmed_at })
    } catch (e) {
      const changed = e instanceof ApiError && (e.code === "guide_changed" || e.code === "guide_no_confirm" || e.status === 404)
      setConfirmNote(changed ? "changed" : "failed")
    }
    setBusy(null)
  }
  const message = async () => {
    if (!g.owner) return
    setBusy("chat")
    try {
      const res = await createChatRoom({ kind: "direct", people: [g.owner.id] })
      router.push(roomHref(String(res.data.id)))
    } catch {
      toast.error(t("chatFailed"), { retry: () => void message() })
    }
    setBusy(null)
  }

  const editLive = isHelpLive("/help/guides/edit")
  const canConfirm = g.ask_confirm && !g.confirmed_at
  const confirmButton = (
    <Button loading={busy === "confirm"} disabled={busy !== null} onClick={confirm}>
      <Icon name="tick-circle" size={18} />
      {t("confirm")}
    </Button>
  )
  return (
    <>
      <PageTitle title={g.title} crumbs={[{ label: tn("help"), href: HELP_HREF }, { label: guidesTitle, href: GUIDES_HREF }]} back={GUIDES_HREF} />
      <MobilePageBar
        back={GUIDES_HREF}
        title={g.title}
        items={[
          ...(writes ? [{ key: "edit", icon: "edit-2" as const, label: editLive ? ta("edit") : `${ta("edit")} · ${tav("notAvailable")}`, ...(editLive ? { href: editHref(String(g.id)) } : { disabled: true }) }] : []),
          { key: "link", icon: "link-2" as const, label: ta("copyLink"), onSelect: () => void copy() },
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
              {writes &&
                (editLive ? (
                  <Button variant="outline" asChild>
                    <Link href={editHref(String(g.id))}>
                      <Icon name="edit-2" size={18} />
                      {ta("edit")}
                    </Link>
                  </Button>
                ) : (
                  <span title={tav("notAvailable")} className="inline-flex cursor-not-allowed">
                    <Button variant="outline" disabled>
                      <Icon name="edit-2" size={18} />
                      {ta("edit")}
                      <span className="sr-only">{tav("notAvailable")}</span>
                    </Button>
                  </span>
                ))}
            </>
          }
        />
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6">
          <article className="flex min-w-0 flex-col gap-5 rounded-xl border bg-card p-4 md:p-8">
            <div className="flex flex-wrap gap-2">
              <span className="inline-flex h-5 items-center rounded-sm bg-success-soft px-2 text-xs font-medium text-success-soft-foreground">{chip}</span>
              <Chip>{[where, g.roles[0] && name(g.roles[0])].filter(Boolean).join(" · ")}</Chip>
              <Chip>{t("updated", { date: date(g.updated_on) })}</Chip>
              {g.language !== locale && <Chip>{t(g.language === "ar" ? "language" : "languageEn")}</Chip>}
              {g.status === "review_due" && <GuideBadge status="reviewDue" />}
            </div>
            <div {...text} className="flex min-w-0 flex-col gap-5">
              <h2 className="text-2xl font-semibold break-words text-foreground">{g.title}</h2>
              {g.summary && <p className="text-base text-foreground">{g.summary}</p>}
              <GuideBlocks guide={g.id} blocks={g.blocks} />
            </div>
            {confirmNote && (
              <div className="flex flex-col items-start gap-2">
                <Note tone="destructive" className="w-full">
                  {t(confirmNote === "changed" ? "guideChanged" : "confirmFailed")}
                </Note>
                {confirmNote === "changed" && (
                  <Button variant="outline" size="sm" onClick={onReload}>
                    {t("showNew")}
                  </Button>
                )}
              </div>
            )}
            {canConfirm && <div className="max-md:hidden">{confirmButton}</div>}
            {g.confirmed_at && (
              <p className="flex items-center gap-2 text-sm text-success">
                <Icon name="tick-circle" size={18} />
                {t("confirmed", { date: date(g.confirmed_at, true) })}
              </p>
            )}
            <Helpful label={t("helpful")} answer={g.my_answer?.helpful} onYes={() => void yes()} onNo={() => setMissing(true)} />
          </article>
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            <Card title={t("about")}>
              <KvRows
                rows={[
                  [t("by"), owner ?? "—"],
                  [t("for"), [where, list(g.roles.map(name))].filter(Boolean).join(" · ")],
                  [t("nextReview"), g.next_review ? date(g.next_review, true) : "—"],
                  [t("readTimes"), t("times", { n: g.reads })],
                ]}
              />
            </Card>
            {g.can_message && owner && (
              <Card title={t("question")} description={t("questionSub")}>
                <Button variant="outline" loading={busy === "chat"} disabled={busy !== null} onClick={message}>
                  <Icon name="message" size={18} />
                  {t("message", { name: first })}
                </Button>
              </Card>
            )}
            {g.related.articles.length + g.related.guides.length > 0 && (
              <Card title={t("related")}>
                <ul className="flex flex-col">
                  {g.related.articles.map((a) => (
                    <LinkRow key={a.slug} href={articleHref(a.slug)} title={b(both(a.title_en, a.title_ar))} sub={`${b(both(a.topic_en, a.topic_ar))} · ${tp("mins", { n: a.minutes })}`} />
                  ))}
                  {g.related.guides.map((x) => (
                    <LinkRow key={x.id} href={guideHref(String(x.id))} title={<bdi>{x.title}</bdi>} sub={chip} />
                  ))}
                </ul>
              </Card>
            )}
          </div>
        </div>
      </PageContainer>
      {canConfirm && <MobileActionBar>{confirmButton}</MobileActionBar>}
      {missing && (
        <MissingDialog
          answer={g.my_answer}
          title={g.title}
          note={t("feedbackNote")}
          save={(answer) => saveHelpGuideAnswer(g.id, answer).then((r) => r.data)}
          onOpenChange={setMissing}
          onSaved={(answer) => {
            setMissing(false)
            answered(answer, tt("feedback"))
          }}
        />
      )}
    </>
  )
}

export function GuideRoute() {
  return useSampleData() ? <GuidePage /> : <LiveGuidePage />
}
