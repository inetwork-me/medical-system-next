"use client"

import * as React from "react"
import { useTranslations } from "next-intl"

import { getHelpGuidePicture, type ApiHelpBlock } from "@/lib/api"
import { Link } from "@/i18n/navigation"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Note } from "./parts"
import { useHelpScreens } from "./screens"

/** One picture from the group's private disk. It is asked for when it comes near the screen, and its room is kept until then. */
export function GuidePicture({ guide, picture, caption, width, height }: { guide: number; picture: number; caption: string; width: number | null; height: number | null }) {
  const t = useTranslations("help.guide")
  const tc = useTranslations("common.actions")
  const box = React.useRef<HTMLDivElement>(null)
  const [near, setNear] = React.useState(false)
  const [attempt, setAttempt] = React.useState(0)
  const [got, setGot] = React.useState<{ attempt: number; url: string | null } | null>(null)

  React.useEffect(() => {
    const el = box.current
    if (!el || near) return
    const seen = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setNear(true), { rootMargin: "300px" })
    seen.observe(el)
    return () => seen.disconnect()
  }, [near])
  React.useEffect(() => {
    if (!near) return
    const abort = new AbortController()
    let url: string | null = null
    getHelpGuidePicture(guide, picture, abort.signal).then(
      (blob) => {
        if (abort.signal.aborted) return
        url = URL.createObjectURL(blob)
        setGot({ attempt, url })
      },
      () => !abort.signal.aborted && setGot({ attempt, url: null })
    )
    return () => {
      abort.abort()
      if (url) URL.revokeObjectURL(url)
    }
  }, [near, guide, picture, attempt])

  const now = got?.attempt === attempt ? got : null
  return (
    <div ref={box} className="overflow-hidden rounded-lg border bg-muted" style={{ aspectRatio: width && height ? `${width} / ${height}` : "16 / 9", maxWidth: width ?? undefined }}>
      {!now ? (
        <Skeleton className="size-full rounded-none" />
      ) : now.url ? (
        // A blob address: the image service of the framework cannot read it.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={now.url} alt={caption} width={width ?? undefined} height={height ?? undefined} className="size-full object-contain" />
      ) : (
        <div className="flex size-full flex-col items-center justify-center gap-2 p-4 text-center">
          <span className="text-xs text-muted-foreground">{t("pictureFailed")}</span>
          <Button variant="outline" size="sm" onClick={() => setAttempt((n) => n + 1)}>
            {tc("tryAgain")}
          </Button>
        </div>
      )}
    </div>
  )
}

/** The blocks of a guide in the writer's order (HLP-06). A button to a page shows only when the reader may open that page. */
export function GuideBlocks({ guide, blocks }: { guide: number; blocks: ApiHelpBlock[] }) {
  const { nameOf } = useHelpScreens()
  return blocks.map((bl) => {
    switch (bl.kind) {
      case "heading":
        return (
          <h3 key={bl.id} className="text-lg font-semibold text-foreground">
            {bl.text}
          </h3>
        )
      case "steps":
        return (
          <ol key={bl.id} className="flex flex-col gap-3">
            {bl.items.map((it, i) => (
              <li key={i} className="flex items-start gap-3">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground tabular-nums">{i + 1}</span>
                <span className="min-w-0 pt-1 text-sm break-words whitespace-pre-line text-foreground">{it}</span>
              </li>
            ))}
          </ol>
        )
      case "picture":
        return bl.picture === null ? null : (
          <figure key={bl.id} className="flex flex-col gap-2">
            <GuidePicture guide={guide} picture={bl.picture} caption={bl.caption} width={bl.width} height={bl.height} />
            <figcaption className="text-xs text-muted-foreground">{bl.caption}</figcaption>
          </figure>
        )
      case "tip":
        return (
          <Note key={bl.id} tone={bl.tone}>
            <span className="whitespace-pre-line">{bl.text}</span>
          </Note>
        )
      case "link":
        return nameOf(bl.screen) === null ? null : (
          <Button key={bl.id} className="self-start" asChild>
            <Link href={bl.screen}>{bl.label}</Link>
          </Button>
        )
    }
  })
}
