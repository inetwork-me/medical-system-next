"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useTranslations } from "next-intl"

import { Link, useRouter } from "@/i18n/navigation"
import { isModuleEnabled } from "@/lib/modules"
import { cn } from "@/lib/utils"
import { PageTitle } from "@/components/shell/page-title"
import { MobileActionBar, PageContainer, PageHeader } from "@/components/shell/page"
import { Icon, type IconName } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { BRANCHES, BRANCH_NAME } from "@/modules/stock/data"
import { GUIDE_FIGURES, HELP_TODAY, OWNERS, ROLES, SCREENS, articleBySlug, type Block, type BlockKind, type Guide, type GuideStatus } from "./data"
import { createGuide, getWorking, newBlockId, saveDraft, useDraft, useGuide, useGuides } from "./store"
import { AddBlockDialog, DeleteGuideDialog, FeedbackDialog, PublishDialog, useHelpfulYes } from "./dialogs"
import {
  Card,
  GUIDES_HREF,
  GuideBadge,
  HELP_HREF,
  HelpFrame,
  Helpful,
  KvRows,
  LinkRow,
  MiniStat,
  MobileList,
  MobilePageBar,
  MobileRow,
  Note,
  Table,
  TD,
  articleHref,
  canEditGuides,
  editHref,
  guideHref,
  num,
  useHelpText,
  useHelpToasts,
} from "./parts"

const FIRST = 6
type Filter = "all" | GuideStatus

/* ================================================================== list */

/** Al Noor guides: tiles, search + status filter, table (guide · branches · who sees it · status · reads · Edit). */
export function GuidesTab() {
  const t = useTranslations("help.guides")
  const ta = useTranslations("help.actions")
  const tt = useTranslations("help.toast")
  const tr = useTranslations("help.roles")
  const { b, date, owner, ar, when } = useHelpText()
  const router = useRouter()
  const guides = useGuides()
  const edit = canEditGuides()
  const [q, setQ] = React.useState("")
  const [filter, setFilter] = React.useState<Filter>("all")
  const [extra, setExtra] = React.useState(0)
  const count = (s: GuideStatus) => guides.filter((g) => g.status === s).length
  const query = q.trim().toLowerCase()
  const rows = guides.filter((g) => (filter === "all" || g.status === filter) && (!query || g.title.en.toLowerCase().includes(query) || g.title.ar.includes(q.trim())))
  const shown = Math.min(FIRST + extra, rows.length)
  const where = (g: Guide) => (g.branches === "all" ? t("all") : g.branches.map((x) => b(BRANCH_NAME[x])).join(ar ? "، " : ", "))
  const who = (g: Guide) => {
    const r = g.roles.map((x) => tr(x))
    return ar ? r.join(" و") : [r[0], ...r.slice(1).map((x) => x.toLowerCase())].join(", ")
  }
  const by = (g: Guide) => `${owner(g.owner)} · ${g.updated === HELP_TODAY ? when(g.updated) : date(g.updated)}`
  const newGuide = () => {
    const id = createGuide(
      [
        { id: newBlockId(), kind: "heading", text: { en: "", ar: "" } },
        { id: newBlockId(), kind: "steps", items: [{ en: "", ar: "" }] },
      ],
      { en: "", ar: "" },
      { en: "", ar: "" }
    )
    router.push(editHref(id))
  }
  const more = () => {
    const n = Math.min(10, rows.length - shown)
    if (n <= 0) return
    setExtra((e) => e + 10)
    toast.info(tt("more", { n }), { description: tt("moreText") })
  }
  return (
    <HelpFrame
      actions={
        edit && (
          <Button onClick={newGuide}>
            <Icon name="add" size={18} />
            {ta("newGuide")}
          </Button>
        )
      }
    >
      <Card title={t("title")} description={t("sub")}>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <MiniStat label={t("published")} value={num(count("published"))} />
          <MiniStat label={t("drafts")} value={num(count("draft"))} />
          <MiniStat label={t("reviewDue")} value={num(count("reviewDue"))} caption={t("olderThan", { n: 6 })} tone="warning" />
          <MiniStat label={t("read")} value={num(GUIDE_FIGURES.readThisMonth)} />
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
                { value: "all" as Filter, label: t("filterAll", { n: guides.length }) },
                { value: "published" as Filter, label: t("filterPublished", { n: count("published") }) },
                { value: "draft" as Filter, label: t("filterDrafts", { n: count("draft") }) },
                { value: "reviewDue" as Filter, label: t("filterReview", { n: count("reviewDue") }) },
              ]}
            />
          </div>
        </div>
        <Table head={[t("guide"), t("branches"), t("who"), t("status"), t("reads"), <span key="a" className="sr-only">{ta("edit")}</span>]} cols={[undefined, "w-[11%]", "w-[18%]", "w-[13%]", "w-[8%]", "w-[88px]"]}>
          {rows.slice(0, shown).map((g) => (
            <tr key={g.id}>
              <td className={TD}>
                <Link href={guideHref(g.id)} className="flex min-w-0 flex-col gap-0.5 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                  <span className="truncate text-sm text-foreground">{b(g.title)}</span>
                  <span className="truncate text-xs text-muted-foreground">{by(g)}</span>
                </Link>
              </td>
              <td className={cn(TD, "truncate text-foreground")}>{where(g)}</td>
              <td className={cn(TD, "truncate text-muted-foreground")}>{who(g)}</td>
              <td className={TD}>
                <GuideBadge status={g.status} />
              </td>
              <td className={cn(TD, "tabular-nums text-foreground")}>{g.status === "draft" ? "—" : num(g.reads)}</td>
              <td className={cn(TD, "text-end")}>
                <Button variant="outline" size="sm" asChild>
                  <Link href={edit ? editHref(g.id) : guideHref(g.id)}>{edit ? ta("edit") : ta("open")}</Link>
                </Button>
              </td>
            </tr>
          ))}
        </Table>
        <MobileList>
          {rows.slice(0, shown).map((g) => (
            <MobileRow key={g.id} icon="buildings" title={b(g.title)} sub={`${where(g)} · ${who(g)}`} badge={<GuideBadge status={g.status} />} href={guideHref(g.id)} label={b(g.title)} />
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

/* ================================================================== blocks (reader + editor) */

const BLOCK_ICON: Record<BlockKind, IconName> = { heading: "text", steps: "task-square", picture: "gallery", tip: "info-circle", link: "link-2" }

function BlockView({ block, onOpen }: { block: Block; onOpen?: () => void }) {
  const { b } = useHelpText()
  const t = useTranslations("help.editor")
  switch (block.kind) {
    case "heading":
      return <h3 className="text-lg font-semibold text-foreground">{b(block.text) || <span className="text-muted-foreground">{t("emptyHeading")}</span>}</h3>
    case "steps":
      return (
        <ol className="flex flex-col gap-3">
          {block.items.map((it, i) => (
            <li key={i} className="flex items-start gap-3">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground tabular-nums">{i + 1}</span>
              <span className="pt-1 text-sm text-foreground">{b(it) || <span className="text-muted-foreground">{t("emptyStep")}</span>}</span>
            </li>
          ))}
        </ol>
      )
    case "picture":
      return (
        <figure className="flex flex-col gap-2">
          <div aria-hidden className="flex flex-col gap-2 rounded-lg border bg-muted p-3">
            <div className="flex items-center justify-between">
              <span className="h-2 w-24 rounded-full bg-border" />
              <span className="rounded-md bg-primary px-2.5 py-1 text-xs text-primary-foreground">{t("shotSave")}</span>
            </div>
            {["bg-success", "bg-warning", "bg-success"].map((c, k) => (
              <div key={k} className="flex items-center gap-3 rounded-md bg-card px-3 py-2">
                <span className={cn("size-3 rounded-sm", k < 2 ? "bg-primary" : "border")} />
                <span className="h-1.5 w-32 rounded-full bg-border" />
                <span className={cn("ms-auto h-1 w-11 rounded-full", c)} />
              </div>
            ))}
          </div>
          <figcaption className="text-xs text-muted-foreground">{b(block.caption)}</figcaption>
        </figure>
      )
    case "tip":
      return <Note tone={block.tone}>{b(block.text) || t("emptyTip")}</Note>
    case "link":
      return onOpen ? (
        <Button className="self-start" asChild>
          <Link href={block.route}>
            <Icon name="add" size={18} />
            {b(block.label)}
          </Link>
        </Button>
      ) : (
        <div className="flex items-center gap-3">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
            <Icon name="link-2" size={16} />
          </span>
          <span className="flex flex-col gap-0.5">
            <span className="text-sm text-foreground">{t("buttonLabel", { label: b(block.label) })}</span>
            <span className="text-xs text-muted-foreground">{t("opens", { screen: b(block.screen) })}</span>
          </span>
        </div>
      )
  }
}

/* ================================================================== reader */

/** Al Noor guide reader: chips · blocks (link block = button) · Helpful | About · Question? (Message the writer) · Related. */
export function GuidePage() {
  const t = useTranslations("help.guide")
  const ta = useTranslations("help.actions")
  const tr = useTranslations("help.roles")
  const tn = useTranslations("shell.nav")
  const tg = useTranslations("help.tabs")
  const tp = useTranslations("help")
  const { b, date, owner, ar } = useHelpText()
  const id = useSearchParams().get("id") ?? ""
  const g = useGuide(id)
  const toasts = useHelpToasts()
  const yes = useHelpfulYes()
  const [feedback, setFeedback] = React.useState(false)
  const crumbs = [
    { label: tn("help"), href: HELP_HREF },
    { label: tg("guides"), href: GUIDES_HREF },
  ]
  if (!g) {
    return (
      <>
        <PageTitle title={t("notFound")} crumbs={crumbs} back={GUIDES_HREF} />
        <PageContainer>
          <div className="rounded-xl border bg-card">
            <EmptyState icon="buildings" title={t("notFound")} description={t("notFoundText")} className="py-16" actions={<Button variant="outline" asChild><Link href={GUIDES_HREF}>{tg("guides")}</Link></Button>} />
          </div>
        </PageContainer>
      </>
    )
  }
  const edit = canEditGuides()
  const where = g.branches === "all" ? t("allBranches") : g.branches.map((x) => b(BRANCH_NAME[x])).join(ar ? "، " : ", ")
  const roles = ar ? g.roles.map((r) => tr(r)).join(" و") : g.roles.map((r) => tr(r).toLowerCase()).join(", ")
  const first = owner(g.owner).replace(/^(Dr\. |د\. )/, "").split(" ")[0]
  const title = b(g.short ?? g.title)
  const related = ["register-patient", "find-patient"].map(articleBySlug).filter(Boolean)
  return (
    <>
      <PageTitle title={title} crumbs={crumbs} back={GUIDES_HREF} />
      <MobilePageBar
        back={GUIDES_HREF}
        title={title}
        items={[edit && { key: "edit", icon: "edit-2" as const, label: ta("edit"), href: editHref(g.id) }, { key: "link", icon: "link-2" as const, label: ta("copyLink"), onSelect: toasts.linkCopied }].filter((x): x is Exclude<typeof x, false> => !!x)}
      />
      <PageContainer>
        <PageHeader
          className="max-md:hidden"
          actions={
            <>
              <Button variant="outline" onClick={toasts.linkCopied}>
                <Icon name="link-2" size={18} />
                {ta("copyLink")}
              </Button>
              {edit && (
                <Button variant="outline" asChild>
                  <Link href={editHref(g.id)}>
                    <Icon name="edit-2" size={18} />
                    {ta("edit")}
                  </Link>
                </Button>
              )}
            </>
          }
        />
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6">
          <article className="flex min-w-0 flex-col gap-5 rounded-xl border bg-card p-4 md:p-8">
            <div className="flex flex-wrap gap-2">
              <span className="inline-flex h-5 items-center rounded-sm bg-success-soft px-2 text-xs font-medium text-success-soft-foreground">{t("chip")}</span>
              <span className="inline-flex h-5 items-center rounded-sm bg-secondary px-2 text-xs font-medium text-muted-foreground">{`${where} · ${ar ? tr(g.roles[0]) : tr(g.roles[0]).toLowerCase()}`}</span>
              <span className="inline-flex h-5 items-center rounded-sm bg-secondary px-2 text-xs font-medium text-muted-foreground">{t("updated", { date: date(g.updated) })}</span>
              {g.status !== "published" && <GuideBadge status={g.status} />}
            </div>
            <h2 className="text-2xl font-semibold text-foreground">{b(g.title)}</h2>
            <p className="text-base text-foreground">{b(g.summary)}</p>
            {g.blocks.map((bl) => (
              <BlockView key={bl.id} block={bl} onOpen={() => undefined} />
            ))}
            <Helpful label={t("helpful")} onYes={() => yes(g.id)} onNo={() => setFeedback(true)} />
          </article>
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            <Card title={t("about")}>
              <KvRows
                rows={[
                  [t("by"), owner(g.owner)],
                  [t("for"), `${where} · ${roles}`],
                  [t("nextReview"), date(g.nextReview, true)],
                  [t("readTimes"), t("times", { n: g.reads })],
                ]}
              />
            </Card>
            {isModuleEnabled("messages") && (
              <Card title={t("question")} description={t("questionSub")}>
                <Button variant="outline" asChild>
                  <Link href="/messages">
                    <Icon name="message" size={18} />
                    {t("message", { name: first })}
                  </Link>
                </Button>
              </Card>
            )}
            <Card title={t("related")}>
              <ul className="flex flex-col">
                {related.map((a) => a && <LinkRow key={a.slug} href={articleHref(a.slug)} title={b(a.title)} sub={`${b({ en: "Patients", ar: "المرضى" })} · ${tp("mins", { n: a.mins })}`} />)}
              </ul>
            </Card>
          </div>
        </div>
      </PageContainer>
      {feedback && <FeedbackDialog target={g.id} title={b(g.title)} onOpenChange={setFeedback} />}
    </>
  )
}

/* ================================================================== editor */

const emptyBlock = (kind: BlockKind, id: string): Block =>
  kind === "heading"
    ? { id, kind, text: { en: "", ar: "" } }
    : kind === "steps"
      ? { id, kind, items: [{ en: "", ar: "" }] }
      : kind === "picture"
        ? { id, kind, caption: { en: "", ar: "" } }
        : kind === "tip"
          ? { id, kind, tone: "info", text: { en: "", ar: "" } }
          : { id, kind, label: { en: "Open New patient", ar: "افتح مريض جديد" }, route: "/patients", screen: { en: "Patients › New patient", ar: "المرضى › مريض جديد" } }

/** Editor field: edits the current language's text (the other language keeps its own). */
function useBiField() {
  const { ar } = useHelpText()
  return {
    get: (v: { en: string; ar: string }) => (ar ? v.ar : v.en),
    set: (v: { en: string; ar: string }, s: string) => (ar ? { ...v, ar: s } : { ...v, en: s }),
  }
}

function BlockEditor({ block, onChange }: { block: Block; onChange: (b: Block) => void }) {
  const t = useTranslations("help.editor")
  const f = useBiField()
  const { b } = useHelpText()
  switch (block.kind) {
    case "heading":
      return <Input value={f.get(block.text)} onChange={(e) => onChange({ ...block, text: f.set(block.text, e.target.value) })} placeholder={t("headingPh")} aria-label={t("kinds.heading")} className="text-lg font-semibold" />
    case "steps":
      return (
        <div className="flex flex-col gap-2">
          {block.items.map((it, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground tabular-nums">{i + 1}</span>
              <Input value={f.get(it)} onChange={(e) => onChange({ ...block, items: block.items.map((x, j) => (j === i ? f.set(x, e.target.value) : x)) })} placeholder={t("stepPh")} aria-label={t("stepN", { n: i + 1 })} />
              <Button variant="ghost" size="icon" aria-label={t("removeStep", { n: i + 1 })} disabled={block.items.length < 2} onClick={() => onChange({ ...block, items: block.items.filter((_, j) => j !== i) })}>
                <Icon name="minus" size={18} />
              </Button>
            </div>
          ))}
          <Button variant="outline" size="sm" className="self-start" onClick={() => onChange({ ...block, items: [...block.items, { en: "", ar: "" }] })}>
            <Icon name="add" size={16} />
            {t("addStep")}
          </Button>
        </div>
      )
    case "picture":
      return (
        <div className="flex flex-col gap-2">
          <BlockView block={block} />
          <Input value={f.get(block.caption)} onChange={(e) => onChange({ ...block, caption: f.set(block.caption, e.target.value) })} placeholder={t("captionPh")} aria-label={t("caption")} />
        </div>
      )
    case "tip":
      return (
        <div className="flex flex-col gap-2">
          <Segmented size="sm" value={block.tone} onValueChange={(v) => onChange({ ...block, tone: v })} aria-label={t("kinds.tip")} className="self-start *:h-6" options={[{ value: "info" as const, label: t("toneInfo") }, { value: "warning" as const, label: t("toneWarning") }]} />
          <Textarea value={f.get(block.text)} onChange={(e) => onChange({ ...block, text: f.set(block.text, e.target.value) })} rows={2} placeholder={t("tipPh")} aria-label={t("kinds.tip")} />
        </div>
      )
    case "link":
      return (
        <div className="grid gap-2 sm:grid-cols-2">
          <Input value={f.get(block.label)} onChange={(e) => onChange({ ...block, label: f.set(block.label, e.target.value) })} aria-label={t("linkLabel")} placeholder={t("linkLabel")} />
          <Select
            value={SCREENS.find((s) => s.name.en === block.screen.en)?.id ?? SCREENS[0].id}
            onValueChange={(v) => {
              const s = SCREENS.find((x) => x.id === v)!
              onChange({ ...block, screen: s.name, route: `/${s.module}` })
            }}
          >
            <SelectTrigger className="w-full" aria-label={t("linkScreen")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SCREENS.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {b(s.name)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )
  }
}

function ToggleChip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
        on ? "border-primary/30 bg-accent text-primary" : "text-muted-foreground hover:text-foreground"
      )}
    >
      <Icon name={on ? "tick-circle" : "add"} size={14} />
      {children}
    </button>
  )
}

/** Guide editor: Add bar · bordered blocks (selected = primary, Move up / down / Remove) · Add a block | Status · Who sees it · Help panel screens · Owner and review. Autosaves. */
export function GuideEditor() {
  const t = useTranslations("help.editor")
  const ta = useTranslations("help.actions")
  const tt = useTranslations("help.toast")
  const tr = useTranslations("help.roles")
  const tn = useTranslations("shell.nav")
  const tg = useTranslations("help.tabs")
  const { b, date } = useHelpText()
  const router = useRouter()
  const id = useSearchParams().get("id") ?? ""
  const saved = useGuide(id)
  const draft = useDraft(id)
  const g = draft?.guide ?? saved
  const f = useBiField()
  const [picked, setSel] = React.useState<string | null | undefined>(undefined)
  const [dlg, setDlg] = React.useState<null | "add" | "publish" | "delete">(null)
  const [initial, setInitial] = React.useState<BlockKind>("steps")
  const crumbs = [
    { label: tn("help"), href: HELP_HREF },
    { label: tg("guides"), href: GUIDES_HREF },
  ]
  // The steps block starts selected (as drawn); after that, whatever the editor picked (null = none).
  const sel = picked !== undefined ? picked : (g?.blocks.find((x) => x.kind === "steps")?.id ?? g?.blocks[0]?.id ?? null)
  if (!g || !canEditGuides()) {
    return (
      <>
        <PageTitle title={t("title")} crumbs={crumbs} back={GUIDES_HREF} />
        <PageContainer>
          <div className="rounded-xl border bg-card">
            <EmptyState icon="lock" title={!g ? t("notFound") : t("noAccess")} description={!g ? t("notFoundText") : t("noAccessText")} className="py-16" actions={<Button variant="outline" asChild><Link href={GUIDES_HREF}>{tg("guides")}</Link></Button>} />
          </div>
        </PageContainer>
      </>
    )
  }
  const update = (patch: Partial<Guide>) => saveDraft({ ...(getWorking(g.id) ?? g), ...patch, updated: HELP_TODAY })
  const setBlock = (nb: Block) => update({ blocks: g.blocks.map((x) => (x.id === nb.id ? nb : x)) })
  const move = (i: number, d: -1 | 1) => {
    const blocks = [...g.blocks]
    const j = i + d
    if (j < 0 || j >= blocks.length) return
    ;[blocks[i], blocks[j]] = [blocks[j], blocks[i]]
    update({ blocks })
  }
  const remove = (bid: string) => update({ blocks: g.blocks.filter((x) => x.id !== bid) })
  const add = (kind: BlockKind) => {
    const nb = emptyBlock(kind, newBlockId())
    const at = sel ? g.blocks.findIndex((x) => x.id === sel) + 1 : g.blocks.length
    const blocks = [...g.blocks.slice(0, at), nb, ...g.blocks.slice(at)]
    update({ blocks })
    setSel(nb.id)
    const under = [...g.blocks.slice(0, at)].reverse().find((x) => x.kind === "heading")
    toast.success(tt("blockAdded", { kind: t(`added.${kind}`) }), { description: under && under.kind === "heading" && b(under.text) ? tt("blockAddedUnder", { heading: b(under.text) }) : tt("blockAddedEnd") })
  }
  const openAdd = (k: BlockKind) => {
    setInitial(k)
    setDlg("add")
  }
  const toggleBranch = (br: (typeof BRANCHES)[number]) => {
    const cur = g.branches === "all" ? [...BRANCHES] : g.branches
    const next = cur.includes(br) ? cur.filter((x) => x !== br) : [...cur, br]
    update({ branches: next.length === BRANCHES.length ? "all" : next.length ? next : cur })
  }
  const toggleRole = (r: (typeof ROLES)[number]) => {
    const next = g.roles.includes(r) ? g.roles.filter((x) => x !== r) : [...g.roles, r]
    if (next.length) update({ roles: next })
  }
  const toggleScreen = (sid: string) => update({ screens: g.screens.includes(sid) ? g.screens.filter((x) => x !== sid) : [...g.screens, sid] })
  const branchOn = (br: (typeof BRANCHES)[number]) => g.branches === "all" || g.branches.includes(br)
  const titleEmpty = !f.get(g.title).trim()
  const addBar: BlockKind[] = ["heading", "steps", "picture", "tip", "link"]
  const statusLine = g.status === "draft" ? t("draft") : t("publishedSince", { date: date(g.publishedSince ?? g.updated) })
  return (
    <>
      <PageTitle title={t("title")} crumbs={crumbs} back={GUIDES_HREF} />
      <MobilePageBar
        back={GUIDES_HREF}
        title={t("title")}
        items={[
          { key: "add", icon: "add", label: t("addBlock"), onSelect: () => openAdd("steps") },
          { key: "delete", icon: "trash", label: ta("delete"), onSelect: () => setDlg("delete"), destructive: true },
        ]}
      />
      <PageContainer className="max-md:pb-24">
        <PageHeader
          className="max-md:hidden"
          actions={
            <>
              <Button variant="outline" onClick={() => setDlg("delete")}>
                <Icon name="trash" size={18} />
                {ta("delete")}
              </Button>
              <Button variant="outline" asChild>
                <Link href={guideHref(g.id)}>
                  <Icon name="eye" size={18} />
                  {ta("preview")}
                </Link>
              </Button>
              <Button onClick={() => setDlg("publish")} disabled={titleEmpty}>
                {ta("publish")}
              </Button>
            </>
          }
        />
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6">
          <div className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 md:p-6">
            <div className="flex flex-wrap items-center gap-2 rounded-[10px] bg-muted p-2">
              <span className="px-1 text-xs text-muted-foreground">{t("add")}</span>
              {addBar.map((k) => (
                <Button key={k} variant="outline" size="sm" className="bg-card" onClick={() => openAdd(k)}>
                  <Icon name={BLOCK_ICON[k]} size={18} />
                  {t(`bar.${k}`)}
                </Button>
              ))}
            </div>
            <Input value={f.get(g.title)} onChange={(e) => update({ title: f.set(g.title, e.target.value) })} placeholder={t("titlePh")} aria-label={t("titleLabel")} className="h-12 border-transparent px-0 text-2xl! font-semibold shadow-none focus-visible:border-input focus-visible:px-3" />
            {titleEmpty && <p className="text-xs text-destructive">{t("errTitle")}</p>}
            <Input value={f.get(g.summary)} onChange={(e) => update({ summary: f.set(g.summary, e.target.value) })} placeholder={t("summaryPh")} aria-label={t("summaryLabel")} className="border-transparent px-0 text-sm! text-muted-foreground shadow-none focus-visible:border-input focus-visible:px-3" />
            <ul className="flex flex-col gap-3">
              {g.blocks.map((bl, i) => {
                const on = sel === bl.id
                return (
                  <li key={bl.id}>
                    <div
                      role="group"
                      aria-label={t(`kinds.${bl.kind}`)}
                      onClick={() => setSel(bl.id)}
                      className={cn("flex flex-col gap-3 rounded-[10px] border p-3 transition-colors", on ? "border-primary ring-1 ring-primary" : "cursor-pointer hover:border-foreground/30")}
                    >
                      {on && (
                        <div className="flex items-center gap-1">
                          <span className="inline-flex h-5 items-center gap-1 rounded-sm bg-accent px-2 text-xs font-medium text-primary">
                            <Icon name={BLOCK_ICON[bl.kind]} size={12} />
                            {t(`kinds.${bl.kind}`)}
                          </span>
                          <span className="flex-1" />
                          <Button variant="ghost" size="icon" className="size-8" aria-label={t("up")} disabled={i === 0} onClick={(e) => (e.stopPropagation(), move(i, -1))}>
                            <Icon name="arrow-up-2" size={18} />
                          </Button>
                          <Button variant="ghost" size="icon" className="size-8" aria-label={t("down")} disabled={i === g.blocks.length - 1} onClick={(e) => (e.stopPropagation(), move(i, 1))}>
                            <Icon name="arrow-down-2" size={18} />
                          </Button>
                          <Button variant="ghost" size="icon" className="size-8" aria-label={t("remove")} onClick={(e) => (e.stopPropagation(), remove(bl.id), setSel(null))}>
                            <Icon name="trash" size={18} />
                          </Button>
                        </div>
                      )}
                      {on ? <BlockEditor block={bl} onChange={setBlock} /> : <BlockView block={bl} />}
                    </div>
                  </li>
                )
              })}
            </ul>
            <button
              type="button"
              onClick={() => openAdd("steps")}
              className="flex h-11 items-center justify-center gap-2 rounded-[10px] border border-dashed text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <Icon name="add" size={18} />
              {t("addBlock")}
            </button>
          </div>
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            <Card title={t("status")} description={t("saved", { time: draft?.savedAt ?? date(g.updated) })}>
              <span className={cn("inline-flex h-5 w-fit items-center gap-1.5 rounded-sm px-2 text-xs font-medium", g.status === "draft" ? "bg-secondary text-muted-foreground" : "bg-success-soft text-success-soft-foreground")}>
                <span className={cn("size-1.5 rounded-full", g.status === "draft" ? "bg-muted-foreground" : "bg-success")} />
                {statusLine}
              </span>
              <p className="text-xs text-muted-foreground">{t("goLive")}</p>
            </Card>
            <Card title={t("who")}>
              <div className="flex flex-col gap-2">
                <span className="text-xs text-foreground">{t("branches")}</span>
                <div className="flex flex-wrap gap-2">
                  {BRANCHES.map((br) => (
                    <ToggleChip key={br} on={branchOn(br)} onClick={() => toggleBranch(br)}>
                      {b(BRANCH_NAME[br])}
                    </ToggleChip>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <span className="text-xs text-foreground">{t("roles")}</span>
                <div className="flex flex-wrap gap-2">
                  {ROLES.map((r) => (
                    <ToggleChip key={r} on={g.roles.includes(r)} onClick={() => toggleRole(r)}>
                      {tr(r)}
                    </ToggleChip>
                  ))}
                </div>
              </div>
            </Card>
            <Card title={t("panel")} description={t("panelSub")}>
              <div className="flex flex-wrap gap-2">
                {SCREENS.map((s) => (
                  <ToggleChip key={s.id} on={g.screens.includes(s.id)} onClick={() => toggleScreen(s.id)}>
                    {b(s.name)}
                  </ToggleChip>
                ))}
              </div>
            </Card>
            <Card title={t("owner")}>
              <div className="flex flex-col gap-1.5">
                <span className="text-xs text-foreground">{t("ownerLabel")}</span>
                <Select value={g.owner} onValueChange={(v) => update({ owner: v })}>
                  <SelectTrigger className="w-full" aria-label={t("ownerLabel")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(OWNERS).map(([k, v]) => (
                      <SelectItem key={k} value={k}>
                        {b(v)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-xs text-foreground">{t("review")}</span>
                <Select value={String(g.reviewMonths)} onValueChange={(v) => update({ reviewMonths: Number(v) })}>
                  <SelectTrigger className="w-full" aria-label={t("review")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[3, 6, 12].map((n) => (
                      <SelectItem key={n} value={String(n)}>
                        {t("reviewEvery", { n, date: date(g.nextReview, true) })}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </Card>
          </div>
        </div>
      </PageContainer>
      <MobileActionBar>
        <Button variant="outline" asChild>
          <Link href={guideHref(g.id)}>{ta("preview")}</Link>
        </Button>
        <Button onClick={() => setDlg("publish")} disabled={titleEmpty}>
          {ta("publish")}
        </Button>
      </MobileActionBar>
      {dlg === "add" && <AddBlockDialog initial={initial} onAdd={add} onOpenChange={(o) => !o && setDlg(null)} />}
      {dlg === "publish" && <PublishDialog guide={g} onDone={() => router.push(guideHref(g.id))} onOpenChange={(o) => !o && setDlg(null)} />}
      {dlg === "delete" && <DeleteGuideDialog guide={g} onDone={() => router.push(GUIDES_HREF)} onOpenChange={(o) => !o && setDlg(null)} />}
    </>
  )
}
