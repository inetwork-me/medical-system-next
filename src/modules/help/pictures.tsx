import { cn } from "@/lib/utils"

/** The drawn pictures of the articles. An article names one by its key; an article with an unknown key shows none. */

function ClaimsPicture({ button }: { button: string }) {
  return (
    <div aria-hidden className="flex flex-col gap-2 rounded-lg border bg-muted p-3">
      <div className="flex items-center justify-between">
        <span className="h-2 w-24 rounded-full bg-border" />
        <span className="rounded-md bg-primary px-2.5 py-1 text-xs text-primary-foreground">{button}</span>
      </div>
      {["bg-success", "bg-warning", "bg-success"].map((c, k) => (
        <div key={k} className="flex items-center gap-3 rounded-md bg-card px-3 py-2">
          <span className={cn("size-3 rounded-sm", k < 2 ? "bg-primary" : "border")} />
          <span className="h-1.5 w-32 rounded-full bg-border" />
          <span className={cn("ms-auto h-1 w-11 rounded-full", c)} />
        </div>
      ))}
    </div>
  )
}

export const PICTURES: Record<string, typeof ClaimsPicture | undefined> = { claims: ClaimsPicture }
