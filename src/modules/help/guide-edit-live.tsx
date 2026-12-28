"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import { useLocale, useTranslations } from "next-intl"

import { ApiError, addHelpGuidePicture, getHelpDraft, newHelpDraft, type ApiHelpBlock, type ApiHelpDraftPage } from "@/lib/api"
import { readOrgBranding } from "@/lib/org"
import { holdsPermission } from "@/lib/permissions"
import { cn } from "@/lib/utils"
import { Link, useRouter } from "@/i18n/navigation"
import { MobileActionBar, PageContainer, PageHeader } from "@/components/shell/page"
import { PageTitle } from "@/components/shell/page-title"
import { useSampleData } from "@/components/shell/session"
import { Icon } from "@/components/ds/icon"
import { Segmented } from "@/components/ds/segmented"
import { EmptyState } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import type { BlockKind } from "./data"
import { AddBlockDialog } from "./dialogs"
import { GuideBlocks, GuidePicture } from "./guide-blocks"
import { MAX_BLOCKS, MAX_STEPS, blockReady, useGuideDraft, type SaveState } from "./guide-draft"
import { CheckRow, DeleteLive, HistoryDialog, PublishLive, ReadersDialog } from "./guide-edit-dialogs"
import { BLOCK_ICON, GuideEditor, ToggleChip } from "./guides"
import { HelpLoadFailed, both, useHelpRead } from "./live"
import { Card, Chip, GUIDES_HREF, HELP_HREF, MobilePageBar, Note, guideHref, useHelpText } from "./parts"
import { useHelpScreens } from "./screens"

const BAR: BlockKind[] = ["heading", "steps", "picture", "tip", "link"]
const MAX_BYTES = 10 * 1024 * 1024

function emptyBlock(kind: BlockKind): ApiHelpBlock {
  const id = `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
  switch (kind) {
    case "heading":
      return { id, kind, text: "" }
    case "steps":
      return { id, kind, items: [""] }
    case "picture":
      return { id, kind, picture: null, caption: "", width: null, height: null }
    case "tip":
      return { id, kind, tone: "info", text: "" }
    case "link":
      return { id, kind, label: "", screen: "" }
  }
}

/** "Today 14:05" or "4 Jan 14:05", Saudi time. */
function useStamp() {
  const t = useTranslations("help")
  const { date } = useHelpText()
  return (iso: string) => {
    const at = new Date(iso)
    const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(d)
    const time = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Riyadh", hour: "2-digit", minute: "2-digit" }).format(at)
    return day(at) === day(new Date()) ? t("todayAt", { time }) : `${date(day(at))} ${time}`
  }
}

/** `months` after a day; the last day of a shorter month when there is no such day. */
function addMonths(day: string, months: number): string {
  const [y, m, d] = day.split("-").map(Number)
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate()
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10)
}

const blockId = (id: string) => `guide-block-${id}`
const focusBlock = (id: string) => requestAnimationFrame(() => document.getElementById(blockId(id))?.focus())

/* ------------------------------------------------------------------ blocks */

function LinkFields({ block, onChange }: { block: Extract<ApiHelpBlock, { kind: "link" }>; onChange: (b: ApiHelpBlock) => void }) {
  const t = useTranslations("help.editor")
  const { groups, nameOf } = useHelpScreens()
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <Input dir="auto" maxLength={120} value={block.label} onChange={(e) => onChange({ ...block, label: e.target.value })} aria-label={t("linkLabel")} placeholder={t("linkLabel")} />
      <Select value={block.screen} onValueChange={(v) => onChange({ ...block, screen: v })}>
        <SelectTrigger className="w-full" aria-label={t("linkScreen")}>
          <SelectValue placeholder={t("linkScreen")} />
        </SelectTrigger>
        <SelectContent>
          {/* A page this writer may not open stays as a colleague chose it. */}
          {block.screen !== "" && nameOf(block.screen) === null && <SelectItem value={block.screen}>{block.screen}</SelectItem>}
          {groups.map((g) => (
            <SelectGroup key={g.module}>
              <SelectLabel>{g.name}</SelectLabel>
              {g.screens.map((s) => (
                <SelectItem key={s.path} value={s.path}>
                  {s.name}
                </SelectItem>
              ))}
            </SelectGroup>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

/** One picture: the tick first, then the file (D457). */
function PictureFields({
  guide,
  block,
  onChange,
  onPicture,
  ensureGuide,
}: {
  guide: number | null
  block: Extract<ApiHelpBlock, { kind: "picture" }>
  onChange: (b: ApiHelpBlock) => void
  onPicture: (blockId: string, picture: { id: number; width: number; height: number }) => void
  ensureGuide: () => Promise<number | null>
}) {
  const t = useTranslations("help.editor")
  const input = React.useRef<HTMLInputElement>(null)
  const [ticked, setTicked] = React.useState(false)
  const [percent, setPercent] = React.useState<number | null>(null)
  const [failed, setFailed] = React.useState<"pictureBad" | "pictureLarge" | "uploadFailed" | null>(null)

  const send = async (file: File) => {
    if (file.size > MAX_BYTES || !["image/png", "image/jpeg"].includes(file.type)) {
      setFailed("pictureBad")
      return
    }
    setFailed(null)
    setPercent(0)
    try {
      const id = await ensureGuide()
      if (id === null) setFailed("uploadFailed")
      else onPicture(block.id, (await addHelpGuidePicture(id, file, setPercent)).data)
    } catch (e) {
      const code = e instanceof ApiError ? e.code : null
      setFailed(code === "guide_picture_large" ? "pictureLarge" : code === "guide_picture_bad" || code === "validation" ? "pictureBad" : "uploadFailed")
    }
    setPercent(null)
  }
  return (
    <div className="flex flex-col gap-2">
      {block.picture !== null && guide !== null ? (
        <GuidePicture guide={guide} picture={block.picture} caption={block.caption} width={block.width} height={block.height} />
      ) : (
        <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed bg-muted p-4">
          <CheckRow checked={ticked} onChange={setTicked} disabled={percent !== null}>
            {t("pictureTick")}
          </CheckRow>
          <Button variant="outline" size="sm" className="bg-card" disabled={!ticked || percent !== null} loading={percent !== null} onClick={() => input.current?.click()}>
            <Icon name="gallery" size={16} />
            {t("choosePicture")}
          </Button>
          <span role="status" className="text-xs text-muted-foreground">
            {percent === null ? t("pictureLimits") : t("uploading", { n: Math.round(percent) })}
          </span>
          <input
            ref={input}
            type="file"
            accept="image/png,image/jpeg"
            className="hidden"
            aria-label={t("choosePicture")}
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ""
              if (file) void send(file)
            }}
          />
        </div>
      )}
      {failed && <Note tone="destructive">{t(failed)}</Note>}
      <Input dir="auto" maxLength={300} value={block.caption} onChange={(e) => onChange({ ...block, caption: e.target.value })} placeholder={t("captionPh")} aria-label={t("caption")} />
    </div>
  )
}

function BlockFields({ block, onChange, ...picture }: { block: ApiHelpBlock; onChange: (b: ApiHelpBlock) => void } & Pick<React.ComponentProps<typeof PictureFields>, "guide" | "onPicture" | "ensureGuide">) {
  const t = useTranslations("help.editor")
  switch (block.kind) {
    case "heading":
      return <Input dir="auto" maxLength={300} value={block.text} onChange={(e) => onChange({ ...block, text: e.target.value })} placeholder={t("headingPh")} aria-label={t("kinds.heading")} className="text-lg font-semibold" />
    case "steps":
      return (
        <div className="flex flex-col gap-2">
          {block.items.map((it, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground tabular-nums">{i + 1}</span>
              <Input dir="auto" maxLength={1000} value={it} onChange={(e) => onChange({ ...block, items: block.items.map((x, j) => (j === i ? e.target.value : x)) })} placeholder={t("stepPh")} aria-label={t("stepN", { n: i + 1 })} />
              <Button variant="ghost" size="icon" aria-label={t("removeStep", { n: i + 1 })} disabled={block.items.length < 2} onClick={() => onChange({ ...block, items: block.items.filter((_, j) => j !== i) })}>
                <Icon name="minus" size={18} />
              </Button>
            </div>
          ))}
          <Button variant="outline" size="sm" className="self-start" disabled={block.items.length >= MAX_STEPS} onClick={() => onChange({ ...block, items: [...block.items, ""] })}>
            <Icon name="add" size={16} />
            {t("addStep")}
          </Button>
        </div>
      )
    case "picture":
      return <PictureFields block={block} onChange={onChange} {...picture} />
    case "tip":
      return (
        <div className="flex flex-col gap-2">
          <Segmented size="sm" value={block.tone} onValueChange={(v) => onChange({ ...block, tone: v })} aria-label={t("kinds.tip")} className="self-start *:h-6" options={[{ value: "info" as const, label: t("toneInfo") }, { value: "warning" as const, label: t("toneWarning") }]} />
          <Textarea dir="auto" maxLength={2000} value={block.text} onChange={(e) => onChange({ ...block, text: e.target.value })} rows={2} placeholder={t("tipPh")} aria-label={t("kinds.tip")} />
        </div>
      )
    case "link":
      return <LinkFields block={block} onChange={onChange} />
  }
}

/** A block that is not selected: what is written so far, with a grey word where nothing is. */
function BlockText({ guide, block }: { guide: number | null; block: ApiHelpBlock }) {
  const t = useTranslations("help.editor")
  const { nameOf } = useHelpScreens()
  const grey = (text: string) => <span className="text-muted-foreground">{text}</span>
  switch (block.kind) {
    case "heading":
      return (
        <h3 dir="auto" className="text-lg font-semibold break-words text-foreground">
          {block.text || grey(t("emptyHeading"))}
        </h3>
      )
    case "steps":
      return (
        <ol className="flex flex-col gap-3">
          {block.items.map((it, i) => (
            <li key={i} className="flex items-start gap-3">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground tabular-nums">{i + 1}</span>
              <span dir="auto" className="min-w-0 pt-1 text-sm break-words text-foreground">
                {it || grey(t("emptyStep"))}
              </span>
            </li>
          ))}
        </ol>
      )
    case "picture":
      return (
        <figure className="flex flex-col gap-2">
          {block.picture !== null && guide !== null ? (
            <GuidePicture guide={guide} picture={block.picture} caption={block.caption} width={block.width} height={block.height} />
          ) : (
            <div className="flex h-24 items-center justify-center rounded-lg border border-dashed bg-muted text-sm text-muted-foreground">{t("noPicture")}</div>
          )}
          <figcaption dir="auto" className="text-xs text-muted-foreground">
            {block.caption}
          </figcaption>
        </figure>
      )
    case "tip":
      return (
        <Note tone={block.tone}>
          <span dir="auto" className="whitespace-pre-line">
            {block.text || t("emptyTip")}
          </span>
        </Note>
      )
    case "link":
      return (
        <div className="flex items-center gap-3">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
            <Icon name="link-2" size={16} />
          </span>
          <span className="flex flex-col gap-0.5">
            <span className="text-sm text-foreground">{t("buttonLabel", { label: block.label })}</span>
            <span className="text-xs text-muted-foreground">{block.screen ? t("opens", { screen: nameOf(block.screen) ?? block.screen }) : t("linkScreen")}</span>
          </span>
        </div>
      )
  }
}

/* ------------------------------------------------------------------ editor */

function Editor({ page, onCreated, onReload }: { page: ApiHelpDraftPage; onCreated: (id: number) => void; onReload: () => void }) {
  const { data: start, choices } = page
  const t = useTranslations("help.editor")
  const ta = useTranslations("help.actions")
  const tt = useTranslations("help.toast")
  const tg = useTranslations("help.guide")
  const tp = useTranslations("help.dialog.publish")
  const tc = useTranslations("common.actions")
  const locale = useLocale() === "ar" ? "ar" : "en"
  const router = useRouter()
  const { b, date, ar } = useHelpText()
  const stamp = useStamp()
  const { groups, nameOf } = useHelpScreens()
  const { crumbs } = useCrumbs()
  const d = useGuideDraft(start, locale, onCreated)
  const { form, change } = d
  const [sel, setSel] = React.useState<string | null>(form.blocks.find((x) => x.kind === "steps")?.id ?? form.blocks[0]?.id ?? null)
  const [dlg, setDlg] = React.useState<null | "add" | "publish" | "delete" | "history" | "readers">(null)
  const [initial, setInitial] = React.useState<BlockKind>("steps")
  const [preview, setPreview] = React.useState(false)
  const [opening, setOpening] = React.useState(false)

  const name = (x: { name_en: string; name_ar: string | null }) => b(both(x.name_en, x.name_ar))
  const person = (x: { name: string; name_ar: string | null }) => b(both(x.name, x.name_ar))
  const list = (names: string[]) => names.join(ar ? "، " : ", ")

  const canPublish = holdsPermission("help.guides.publish")
  const canDelete = holdsPermission("help.guides.delete")
  const titleEmpty = !form.title.trim()
  const needs = [
    titleEmpty && t("needTitle"),
    form.blocks.length === 0 && t("needBlock"),
    form.blocks.some((x) => !blockReady(x)) && t("needFinish"),
    form.roles.length === 0 && t("needRole"),
    !choices.owners.some((o) => o.id === form.owner) && t("needOwner"),
  ].filter((x): x is string => x !== false)
  const blocked = needs.length > 0 || !canPublish || d.state === "conflict" || d.state === "gone"
  const full = form.blocks.length >= MAX_BLOCKS

  const set = (patch: Partial<typeof form>) => change((f) => ({ ...f, ...patch }))
  const setBlock = (nb: ApiHelpBlock) => change((f) => ({ ...f, blocks: f.blocks.map((x) => (x.id === nb.id ? nb : x)) }))
  const setPicture = (id: string, p: { id: number; width: number; height: number }) =>
    change((f) => ({ ...f, blocks: f.blocks.map((x) => (x.id === id && x.kind === "picture" ? { ...x, picture: p.id, width: p.width, height: p.height } : x)) }))
  const move = (i: number, by: -1 | 1) =>
    change((f) => {
      const blocks = [...f.blocks]
      ;[blocks[i], blocks[i + by]] = [blocks[i + by], blocks[i]]
      return { ...f, blocks }
    })
  const remove = (i: number) => {
    const next = form.blocks[i + 1] ?? form.blocks[i - 1] ?? null
    set({ blocks: form.blocks.filter((_, j) => j !== i) })
    setSel(null)
    if (next) focusBlock(next.id)
  }
  const add = (kind: BlockKind) => {
    const nb = emptyBlock(kind)
    const found = form.blocks.findIndex((x) => x.id === sel)
    const at = found < 0 ? form.blocks.length : found + 1
    set({ blocks: [...form.blocks.slice(0, at), nb, ...form.blocks.slice(at)] })
    setSel(nb.id)
    focusBlock(nb.id)
    const under = form.blocks.slice(0, at).findLast((x) => x.kind === "heading")
    toast.success(tt("blockAdded", { kind: t(`added.${kind}`) }), { description: under?.kind === "heading" && under.text ? tt("blockAddedUnder", { heading: under.text }) : tt("blockAddedEnd") })
  }
  const openAdd = (k: BlockKind) => {
    setInitial(k)
    setDlg("add")
  }
  const toggle = <T,>(all: T[], x: T) => (all.includes(x) ? all.filter((y) => y !== x) : [...all, x])
  // The last branch or role stays on: a guide is always for someone.
  const toggleBranch = (id: number) => {
    const next = toggle(form.branches, id)
    if (next.length) set({ branches: next })
  }
  const toggleRole = (id: number) => {
    const next = toggle(form.roles, id)
    if (next.length) set({ roles: next })
  }
  const openPublish = async () => {
    setOpening(true)
    const saved = await d.save(true)
    setOpening(false)
    if (saved) setDlg("publish")
  }

  // A guide for every branch keeps the branches the writer does not belong to when one of the writer's own is switched off.
  const elsewhere = start.all_branches && !holdsPermission("branches.access-all")
  const publishBranches =
    start.all_branches && form.branches.length === choices.branches.length
      ? tp("allBranches")
      : list([...[...choices.branches.filter((x) => form.branches.includes(x.id)), ...start.other_branches].map(name), ...(elsewhere ? [t("branchesElsewhere")] : [])])
  const publishRoles = list(choices.roles.filter((r) => form.roles.includes(r.id)).map(name))
  const count = start.confirmed ? t("confirmedCount", { n: start.confirmed.n, m: start.confirmed.m }) : ""
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(new Date())
  const unknownScreens = form.screens.filter((s) => nameOf(s) === null)

  const saveLine: Record<SaveState, string> = {
    idle: d.savedAt ? t("saved", { time: stamp(d.savedAt) }) : t("notSaved"),
    waiting: d.savedAt ? t("saved", { time: stamp(d.savedAt) }) : t("notSaved"),
    saving: tc("saving"),
    failed: t("saveFailedShort"),
    refused: t("saveFailedShort"),
    gone: t("saveFailedShort"),
    conflict: t("saveFailedShort"),
  }
  const problem =
    d.state === "conflict" && d.conflict ? (
      <div className="flex flex-col gap-2">
        <Note tone="warning">
          {t("conflict", { name: d.conflict.name ? b(both(d.conflict.name, d.conflict.name_ar)) : t("colleague"), time: d.conflict.at ? stamp(d.conflict.at) : "—" })}
        </Note>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={onReload}>
            {t("loadTheirs")}
          </Button>
          <Button variant="outline" size="sm" onClick={d.keepMine}>
            {t("keepMine")}
          </Button>
        </div>
      </div>
    ) : d.state === "failed" || d.state === "refused" ? (
      <div className="flex flex-col items-start gap-2">
        <Note tone="destructive" className="w-full">
          {t(d.state === "failed" ? "saveFailed" : "saveRefused")}
        </Note>
        <Button variant="outline" size="sm" onClick={() => void d.save()}>
          {tc("tryAgain")}
        </Button>
      </div>
    ) : d.state === "gone" ? (
      <Note tone="destructive">{t("gone")}</Note>
    ) : null

  if (preview) {
    const back = (
      <Button variant="outline" onClick={() => setPreview(false)}>
        <Icon name="edit-2" size={18} />
        {t("backToEdit")}
      </Button>
    )
    const blocks = form.blocks.filter(blockReady).map((x) => (x.kind === "steps" ? { ...x, items: x.items.filter((i) => i.trim() !== "") } : x))
    return (
      <>
        <PageTitle title={t("title")} crumbs={crumbs} back={GUIDES_HREF} />
        <MobilePageBar back={GUIDES_HREF} title={t("title")} />
        <PageContainer className="max-md:pb-24">
          <PageHeader className="max-md:hidden" actions={back} />
          <article className="flex min-w-0 flex-col gap-5 rounded-xl border bg-card p-4 md:p-8">
            <div className="flex flex-wrap gap-2">
              <span className="inline-flex h-5 items-center rounded-sm bg-warning-soft px-2 text-xs font-medium text-warning-soft-foreground">{t("previewDraft")}</span>
              <Chip>{[publishBranches, publishRoles].filter(Boolean).join(" · ")}</Chip>
            </div>
            <div dir="auto" className="flex min-w-0 flex-col gap-5">
              <h2 dir="auto" className="text-2xl font-semibold break-words text-foreground">
                {form.title}
              </h2>
              {form.summary && (
                <p dir="auto" className="text-base text-foreground">
                  {form.summary}
                </p>
              )}
              <GuideBlocks guide={d.id ?? 0} blocks={blocks} />
            </div>
            <p className="border-t pt-5 text-sm text-muted-foreground">{tg("helpful")}</p>
          </article>
        </PageContainer>
        <MobileActionBar>{back}</MobileActionBar>
      </>
    )
  }

  const publishButton = (
    <Button onClick={() => void openPublish()} loading={opening} disabled={blocked || opening}>
      {ta("publish")}
    </Button>
  )
  return (
    <>
      <PageTitle title={t("title")} crumbs={crumbs} back={GUIDES_HREF} />
      <MobilePageBar
        back={GUIDES_HREF}
        title={t("title")}
        items={[
          { key: "add", icon: "add", label: t("addBlock"), onSelect: () => openAdd("steps"), disabled: full },
          ...(canDelete && d.id !== null ? [{ key: "delete", icon: "trash" as const, label: ta("delete"), onSelect: () => setDlg("delete"), destructive: true }] : []),
        ]}
      />
      <PageContainer className="max-md:pb-24">
        <PageHeader
          className="max-md:hidden"
          actions={
            <>
              {canDelete && (
                <Button variant="outline" disabled={d.id === null} onClick={() => setDlg("delete")}>
                  <Icon name="trash" size={18} />
                  {ta("delete")}
                </Button>
              )}
              <Button variant="outline" onClick={() => setPreview(true)}>
                <Icon name="eye" size={18} />
                {ta("preview")}
              </Button>
              {publishButton}
            </>
          }
        />
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6">
          <div className="flex min-w-0 flex-col gap-4 rounded-xl border bg-card p-4 md:p-6">
            {problem}
            <div className="flex flex-wrap items-center gap-2 rounded-[10px] bg-muted p-2">
              <span className="px-1 text-xs text-muted-foreground">{t("add")}</span>
              {BAR.map((k) => (
                <Button key={k} variant="outline" size="sm" className="bg-card" disabled={full} onClick={() => openAdd(k)}>
                  <Icon name={BLOCK_ICON[k]} size={18} />
                  {t(`bar.${k}`)}
                </Button>
              ))}
            </div>
            <Input dir="auto" maxLength={160} value={form.title} onChange={(e) => set({ title: e.target.value })} placeholder={t("titlePh")} aria-label={t("titleLabel")} className="h-12 border-transparent px-0 text-2xl! font-semibold shadow-none focus-visible:border-input focus-visible:px-3" />
            {titleEmpty && <p className="text-xs text-destructive">{t("errTitle")}</p>}
            <Input dir="auto" maxLength={300} value={form.summary} onChange={(e) => set({ summary: e.target.value })} placeholder={t("summaryPh")} aria-label={t("summaryLabel")} className="border-transparent px-0 text-sm! text-muted-foreground shadow-none focus-visible:border-input focus-visible:px-3" />
            <Note tone="info">{t("noPatient")}</Note>
            <ul className="flex flex-col gap-3">
              {form.blocks.map((bl, i) => {
                const on = sel === bl.id
                return (
                  <li key={bl.id}>
                    <div
                      id={blockId(bl.id)}
                      role="group"
                      tabIndex={0}
                      aria-label={t(`kinds.${bl.kind}`)}
                      onClick={() => setSel(bl.id)}
                      onKeyDown={(e) => {
                        if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return
                        e.preventDefault()
                        setSel(bl.id)
                      }}
                      className={cn(
                        "flex flex-col gap-3 rounded-[10px] border p-3 transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                        on ? "border-primary ring-1 ring-primary" : "cursor-pointer hover:border-foreground/30"
                      )}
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
                          <Button variant="ghost" size="icon" className="size-8" aria-label={t("down")} disabled={i === form.blocks.length - 1} onClick={(e) => (e.stopPropagation(), move(i, 1))}>
                            <Icon name="arrow-down-2" size={18} />
                          </Button>
                          <Button variant="ghost" size="icon" className="size-8" aria-label={t("remove")} onClick={(e) => (e.stopPropagation(), remove(i))}>
                            <Icon name="trash" size={18} />
                          </Button>
                        </div>
                      )}
                      {on ? (
                        <BlockFields block={bl} onChange={setBlock} guide={d.id} onPicture={setPicture} ensureGuide={() => d.save(true).then(() => d.lastId())} />
                      ) : (
                        <BlockText guide={d.id} block={bl} />
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
            <button
              type="button"
              disabled={full}
              onClick={() => openAdd("steps")}
              className="flex h-11 items-center justify-center gap-2 rounded-[10px] border border-dashed text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Icon name="add" size={18} />
              {t("addBlock")}
            </button>
            {full && <p className="text-xs text-muted-foreground">{t("full", { n: MAX_BLOCKS })}</p>}
          </div>
          <div className="flex min-w-0 flex-col gap-4 xl:gap-6">
            <Card title={t("status")} description={<span role="status">{saveLine[d.state]}</span>}>
              <span className={cn("inline-flex h-5 w-fit items-center gap-1.5 rounded-sm px-2 text-xs font-medium", start.state === "draft" ? "bg-secondary text-muted-foreground" : "bg-success-soft text-success-soft-foreground")}>
                <span className={cn("size-1.5 rounded-full", start.state === "draft" ? "bg-muted-foreground" : "bg-success")} />
                {start.state === "draft" || !start.published_since ? t("draft") : t("publishedSince", { date: date(start.published_since) })}
              </span>
              <p className="text-xs text-muted-foreground">{t("goLive")}</p>
              {needs.length > 0 && <p className="text-xs text-muted-foreground">{t("needs", { list: list(needs) })}</p>}
              {!canPublish && choices.publishers && choices.publishers.length > 0 && <p className="text-xs text-foreground">{t("whoPublishes", { names: list(choices.publishers.map(person)) })}</p>}
              {(start.version !== null || start.confirmed) && (
                <div className="flex flex-wrap gap-2">
                  {start.version !== null && (
                    <Button variant="outline" size="sm" onClick={() => setDlg("history")}>
                      {t("history")}
                    </Button>
                  )}
                  {start.confirmed && (
                    <Button variant="outline" size="sm" onClick={() => setDlg("readers")}>
                      {count}
                    </Button>
                  )}
                </div>
              )}
            </Card>
            <Card title={t("who")}>
              <div className="flex flex-col gap-2">
                <span className="text-xs text-foreground">{t("branches")}</span>
                <div className="flex flex-wrap gap-2">
                  {choices.branches.map((x) => (
                    <ToggleChip key={x.id} on={form.branches.includes(x.id)} onClick={() => toggleBranch(x.id)}>
                      {name(x)}
                    </ToggleChip>
                  ))}
                </div>
                {start.other_branches.length > 0 && <span className="text-xs text-muted-foreground">{t("otherBranches", { names: list(start.other_branches.map(name)) })}</span>}
              </div>
              <div className="flex flex-col gap-2">
                <span className="text-xs text-foreground">{t("roles")}</span>
                <div className="flex flex-wrap gap-2">
                  {choices.roles.map((r) => (
                    <ToggleChip key={r.id} on={form.roles.includes(r.id)} onClick={() => toggleRole(r.id)}>
                      {name(r)}
                    </ToggleChip>
                  ))}
                </div>
              </div>
            </Card>
            <Card title={t("panel")} description={t("panelSub")}>
              {groups.map((g) => (
                <div key={g.module} className="flex flex-col gap-2">
                  <span className="text-xs text-foreground">{g.name}</span>
                  <div className="flex flex-wrap gap-2">
                    {g.screens.map((s) => (
                      <ToggleChip key={s.path} on={form.screens.includes(s.path)} onClick={() => set({ screens: toggle(form.screens, s.path) })}>
                        {s.name}
                      </ToggleChip>
                    ))}
                  </div>
                </div>
              ))}
              {unknownScreens.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {unknownScreens.map((s) => (
                    <ToggleChip key={s} on onClick={() => set({ screens: toggle(form.screens, s) })}>
                      <span dir="ltr">{s}</span>
                    </ToggleChip>
                  ))}
                </div>
              )}
            </Card>
            <Card title={t("owner")}>
              <div className="flex flex-col gap-1.5">
                <span className="text-xs text-foreground">{t("ownerLabel")}</span>
                <Select value={choices.owners.some((o) => o.id === form.owner) ? String(form.owner) : ""} onValueChange={(v) => set({ owner: Number(v) })}>
                  <SelectTrigger className="w-full" aria-label={t("ownerLabel")}>
                    <SelectValue placeholder={t("ownerLabel")} />
                  </SelectTrigger>
                  <SelectContent>
                    {choices.owners.map((o) => (
                      <SelectItem key={o.id} value={String(o.id)}>
                        {person(o)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-xs text-foreground">{t("review")}</span>
                <Select value={String(form.review_months)} onValueChange={(v) => set({ review_months: Number(v) })}>
                  <SelectTrigger className="w-full" aria-label={t("review")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[3, 6, 12].map((n) => (
                      <SelectItem key={n} value={String(n)}>
                        {t("reviewEvery", { n, date: date(addMonths(start.last_published ?? today, n), true) })}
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
        <Button variant="outline" disabled={full} onClick={() => openAdd("steps")}>
          {t("addBlock")}
        </Button>
        <Button variant="outline" onClick={() => setPreview(true)}>
          {ta("preview")}
        </Button>
        {publishButton}
      </MobileActionBar>
      {dlg === "add" && <AddBlockDialog initial={initial} onAdd={add} onOpenChange={(o) => !o && setDlg(null)} />}
      {dlg === "publish" && d.id !== null && (
        <PublishLive
          id={d.id}
          revision={d.lastRevision()}
          title={form.title}
          branches={publishBranches}
          roles={publishRoles}
          screens={form.screens.length}
          chat={choices.chat}
          onClose={() => setDlg(null)}
          onConflict={(c) => {
            setDlg(null)
            d.refused(c)
          }}
          onDone={() => {
            d.stop()
            router.push(guideHref(String(d.id)))
          }}
        />
      )}
      {dlg === "delete" && d.id !== null && (
        <DeleteLive
          id={d.id}
          title={form.title}
          reads={start.reads}
          onClose={() => setDlg(null)}
          onDone={() => {
            d.stop()
            router.push(GUIDES_HREF)
          }}
        />
      )}
      {dlg === "history" && d.id !== null && (
        <HistoryDialog
          id={d.id}
          onClose={() => setDlg(null)}
          onUse={(v) => {
            set({ title: v.title, summary: v.summary, blocks: v.blocks })
            setSel(null)
            setDlg(null)
            toast.success(tt("versionUsed", { n: v.number }))
          }}
        />
      )}
      {dlg === "readers" && d.id !== null && <ReadersDialog id={d.id} count={count} onClose={() => setDlg(null)} />}
    </>
  )
}

/* ------------------------------------------------------------------ page */

function useCrumbs() {
  const tn = useTranslations("shell.nav")
  const tg = useTranslations("help.tabs")
  const { b } = useHelpText()
  const brand = readOrgBranding()
  const group = brand ? b(brand.short) : ""
  const guides = group ? tg("guidesOf", { name: group }) : tg("guidesPlain")
  return { guides, crumbs: [{ label: tn("help"), href: HELP_HREF }, { label: guides, href: GUIDES_HREF }] }
}

function EditorLoading() {
  return (
    <div role="status" aria-busy className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_336px] xl:items-start xl:gap-6">
      <div className="flex flex-col gap-4 rounded-xl border bg-card p-4 md:p-6">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-10 w-80 max-w-full" />
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-24 w-full" />
        ))}
      </div>
      <Skeleton className="h-44 w-full rounded-xl" />
    </div>
  )
}

const number = (v: string | null) => (v && /^[1-9][0-9]{0,15}$/.test(v) ? v : null)

/** Write and publish a guide on a real session (HLP-07). `?id=` opens one, `?request=` starts one from a colleague's request. */
function LiveGuideEditor() {
  const t = useTranslations("help.editor")
  const { guides, crumbs } = useCrumbs()
  const search = useSearchParams()
  const writes = holdsPermission("help.guides.edit")
  // A new guide gets its number while it is written: the address changes and the open editor stays.
  const [made, setMade] = React.useState<{ from: string; id: string } | null>(null)
  const id = search.get("id")
  const asked = id === null ? `new:${number(search.get("request")) ?? ""}` : number(id)
  const key = made && made.id === id ? made.from : asked
  const read = useHelpRead(writes ? key : null, (k, signal) => (k.startsWith("new:") ? newHelpDraft(Number(k.slice(4)) || null, signal) : getHelpDraft(Number(k), signal)))
  if (read.data && key)
    return (
      <Editor
        key={key}
        page={read.data}
        onCreated={(n) => {
          setMade({ from: key, id: String(n) })
          window.history.replaceState(null, "", `${window.location.pathname}?id=${n}`)
        }}
        onReload={() => {
          setMade(null)
          read.reload()
        }}
      />
    )
  return (
    <>
      <PageTitle title={t("title")} crumbs={crumbs} back={GUIDES_HREF} />
      <MobilePageBar back={GUIDES_HREF} title={t("title")} />
      <PageContainer>
        {writes && read.state === "loading" ? (
          <EditorLoading />
        ) : writes && read.state === "error" ? (
          <HelpLoadFailed onRetry={read.reload} />
        ) : (
          <div className="rounded-xl border bg-card">
            <EmptyState
              icon="lock"
              title={t(writes ? "notFound" : "noAccess")}
              description={t(writes ? "notFoundText" : "noAccessPlain")}
              className="py-16"
              actions={
                <Button variant="outline" asChild>
                  <Link href={GUIDES_HREF}>{guides}</Link>
                </Button>
              }
            />
          </div>
        )}
      </PageContainer>
    </>
  )
}

export function GuideEditorRoute() {
  return useSampleData() ? <GuideEditor /> : <LiveGuideEditor />
}
