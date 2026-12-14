"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"

import { cn } from "@/lib/utils"
import { Link } from "@/i18n/navigation"
import type { Bi } from "@/lib/mock/bi"
import { Icon } from "@/components/ds/icon"
import { Field } from "@/components/ds/field"
import { ResponsiveDialog } from "@/components/ds/responsive-dialog"
import { EmptyState } from "@/components/ds/states"
import { StatusBadge, type StatusTone } from "@/components/ds/status-badge"
import { toast } from "@/components/ds/toast"
import { useAuthMode } from "@/components/shell/session"
import { Truncate } from "@/components/ds/truncate"
import { Widget } from "@/components/ds/widget"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ClinicPage, useCurrentClinic } from "./clinic/frame"
import { floorOfRoom, type Clinic, type Room, type RoomStatus } from "./data"
import { ClinicsFrame } from "./frame"
import { clinicHref } from "./href"
import { updateClinic, useClinics } from "./store"
import { useClinicText } from "./text"
import { addRoom, roomFromApi, useCanEditClinics, useClinicRooms, useRoomsBoard } from "./rooms-source"
import type { ApiRoomType } from "@/lib/api"

/** Room state colours (brief §5): in use = primary/accent, free = success-soft, cleaning = warning-soft, closed = muted. */
export const ROOM_TILE: Record<RoomStatus, string> = {
  inUse: "bg-accent text-primary",
  free: "bg-success-soft text-success-soft-foreground",
  cleaning: "bg-warning-soft text-warning-soft-foreground",
  closed: "bg-muted text-muted-foreground",
}
const ROOM_TONE: Record<RoomStatus, StatusTone> = { inUse: "info", free: "success", cleaning: "warning", closed: "neutral" }
const SWATCH: Record<RoomStatus, string> = { inUse: "bg-primary", free: "bg-success", cleaning: "bg-warning", closed: "bg-muted-foreground" }
const STATES: RoomStatus[] = ["inUse", "free", "cleaning", "closed"]

/* ================================================================== clinic page · Rooms */

/** Clinic page · Rooms: Widget / Clinic Rooms — room cards (2 per row when wide, 1 on mobile) with status and equipment chips; Add room. */
export function ClinicRoomsPage() {
  const c = useCurrentClinic()
  const t = useTranslations("clinics.rooms")
  const tc = useTranslations("common.actions")
  const locale = useLocale()
  const [adding, setAdding] = React.useState(false)
  // On the real session (CLN-07) the rooms come from the API; in the sample build they stay in the Clinics store.
  const live = !!c.live
  const src = useClinicRooms(c.key, live)
  const canEdit = useCanEditClinics()
  const rooms: Room[] = live ? src.rooms.map((r) => roomFromApi(r, TYPES, locale)) : c.rooms
  const loading = live && src.state === "loading"
  const failed = live && src.state === "error"
  return (
    <ClinicPage>
      <Widget
        title={t("title")}
        description={loading || failed ? undefined : t("text", { n: rooms.length })}
        className="gap-4 p-4 md:p-5"
        action={
          !live || canEdit ? (
            <Button variant="outline" size="sm" className="shrink-0" onClick={() => setAdding(true)} disabled={loading || failed}>
              <Icon name="add" size={16} />
              {t("add")}
            </Button>
          ) : undefined
        }
      >
        {loading ? (
          <Skeleton className="h-28 w-full rounded-xl" />
        ) : failed ? (
          <div role="alert" className="flex flex-col items-start gap-2 rounded-lg bg-muted p-3">
            <p className="text-sm text-muted-foreground">{t("failed")}</p>
            <Button variant="outline" size="sm" onClick={src.reload}>
              {tc("tryAgain")}
            </Button>
          </div>
        ) : rooms.length === 0 ? (
          <EmptyState icon="hospital" title={t("empty")} description={t("emptyText")} className="py-10" />
        ) : (
          <ul className="grid grid-cols-1 gap-4 @xl/widget:grid-cols-2">
            {rooms.map((r) => (
              <RoomCard key={r.number} room={r} />
            ))}
          </ul>
        )}
      </Widget>
      {adding && <AddRoomDialog clinic={c} live={live} nextNumber={src.nextNumber} onAdded={src.reload} onOpenChange={setAdding} />}
    </ClinicPage>
  )
}

function RoomCard({ room: r }: { room: Room }) {
  const t = useTranslations("clinics.rooms")
  const { b } = useClinicText()
  const line =
    r.status === "inUse"
      ? r.occupant
        ? t("since", { who: b(r.occupant), time: r.since ?? "" })
        : t("inUseSince", { time: r.since ?? "" })
      : r.status === "free"
        ? t("ready")
        : r.status === "cleaning"
          ? t("readyIn", { n: r.readyIn ?? 5 })
          : t("closedText")
  return (
    <li className="flex flex-col gap-3 rounded-xl border bg-card p-4">
      <div className="flex items-center gap-2.5">
        <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-lg text-sm font-medium tabular-nums", ROOM_TILE[r.status])}>{r.number}</span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-sm font-medium">{b(r.type)}</span>
          <span className="truncate text-xs text-muted-foreground tabular-nums">{line}</span>
        </div>
        <StatusBadge tone={ROOM_TONE[r.status]}>{t(`status.${r.status}`)}</StatusBadge>
      </div>
      {r.equipment.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {r.equipment.map((e) => (
            <li key={e.en} className="inline-flex h-6 items-center rounded-full border bg-card px-2.5 text-xs font-medium">
              {b(e)}
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}

/* ================================================================== module tab · Rooms board */

/** Clinics · Rooms (module tab): Widget / Rooms Board — legend, then every clinic's rooms by floor; a tile opens that clinic's Rooms tab. */
export function RoomsBoardPage() {
  const t = useTranslations("clinics.board")
  const tr = useTranslations("clinics.rooms")
  const tc = useTranslations("common.actions")
  const live = useAuthMode() === "api"
  const clinics = useClinics()
  const src = useRoomsBoard(live)
  const { b } = useClinicText()
  // The sample build reads the Clinics store (Home care has no rooms, v13.2: it stays off the board); on the real session the tiles are the API's. v15.2: the clinic's own name.
  const tiles: BoardTile[] = live
    ? src.rooms.map((r) => ({ number: r.number, floor: r.floor, status: BOARD_STATUS[r.status], key: String(r.clinic.id), clinic: b({ en: r.clinic.name_en, ar: r.clinic.name_ar }) }))
    : clinics.filter((c) => c.hasRooms).flatMap((c) => c.rooms.map((r) => ({ number: r.number, floor: floorOfRoom(r.number), status: r.status, key: c.key, clinic: b(c.name) })))
  const floors = [...new Set(tiles.map((x) => x.floor))].sort((x, y) => x - y)
  const loading = live && src.state === "loading"
  const failed = live && src.state === "error"
  return (
    <ClinicsFrame>
      <Widget title={t("title")} description={t("text")} className="gap-4 p-4 md:p-5">
        <ul className="flex flex-wrap gap-x-3.5 gap-y-2" aria-label={t("legend")}>
          {STATES.map((s) => (
            <li key={s} className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className={cn("size-2.5 rounded-[3px]", SWATCH[s])} aria-hidden />
              {tr(`status.${s}`)}
            </li>
          ))}
        </ul>
        {loading ? (
          <div className="flex flex-wrap gap-2" aria-hidden>
            {Array.from({ length: 12 }, (_, i) => (
              <Skeleton key={i} className="h-16 w-24 rounded-lg @xl/widget:w-32" />
            ))}
          </div>
        ) : failed ? (
          <div role="alert" className="flex flex-col items-start gap-2 rounded-lg bg-muted p-3">
            <p className="text-sm text-muted-foreground">{tr("failed")}</p>
            <Button variant="outline" size="sm" onClick={src.reload}>
              {tc("tryAgain")}
            </Button>
          </div>
        ) : (
          floors.map((f) => (
            <section key={f} className="flex flex-col gap-2">
              <h3 className="text-xs font-medium">{f === 0 ? t("ground") : t("floor", { n: f })}</h3>
              <ul className="flex flex-wrap gap-2">
                {tiles
                  .filter((x) => x.floor === f)
                  .sort((x, y) => x.number.localeCompare(y.number, undefined, { numeric: true }))
                  .map((x) => (
                    <li key={`${x.key}-${x.number}`}>
                      <Link
                        href={clinicHref(x.key, "rooms")}
                        aria-label={t("open", { n: x.number, clinic: x.clinic, status: tr(`status.${x.status}`) })}
                        className={cn(
                          "flex h-full w-24 flex-col gap-0.5 rounded-lg p-2.5 outline-none transition-opacity hover:opacity-80 focus-visible:ring-[3px] focus-visible:ring-ring/50 @xl/widget:w-32",
                          ROOM_TILE[x.status]
                        )}
                      >
                        <span className="text-sm font-medium tabular-nums">{x.number}</span>
                        <Truncate lines={2} className="text-xs">
                          {x.clinic}
                        </Truncate>
                      </Link>
                    </li>
                  ))}
              </ul>
            </section>
          ))
        )}
      </Widget>
    </ClinicsFrame>
  )
}

type BoardTile = { number: string; floor: number; status: RoomStatus; key: string; clinic: string }
const BOARD_STATUS: Record<"in_use" | "free" | "cleaning" | "closed", RoomStatus> = { in_use: "inUse", free: "free", cleaning: "cleaning", closed: "closed" }

/* ================================================================== Add room */

const TYPES: Record<string, Bi> = {
  consultation: { en: "Consultation", ar: "كشف" },
  procedures: { en: "Procedures", ar: "إجراءات" },
  vaccination: { en: "Vaccination", ar: "تطعيمات" },
  dental: { en: "Dental chair", ar: "كرسي أسنان" },
  eye: { en: "Eye exam", ar: "فحص عيون" },
}

/** Overlay · Add room: Room number* | Type · Equipment (comma separated) → toast "Room 105 added". */
function AddRoomDialog({
  clinic: c,
  live,
  nextNumber,
  onAdded,
  onOpenChange,
}: {
  clinic: Clinic
  live: boolean
  nextNumber: string
  onAdded: () => void
  onOpenChange: (o: boolean) => void
}) {
  const t = useTranslations("clinics.addRoom")
  const clinics = useClinics()
  const taken = new Set(live ? [] : clinics.flatMap((x) => x.rooms.map((r) => r.number)))
  const suggest = (() => {
    // On the real session the API suggests the number: the clinic's highest + 1 (or floor x 100 + 1) that no room of the branch has.
    if (live) return nextNumber
    const mine = c.rooms.map((r) => Number(r.number)).filter(Boolean)
    let n = mine.length ? Math.max(...mine) + 1 : c.floor * 100 + 1
    while (taken.has(String(n))) n++
    return String(n)
  })()
  const [number, setNumber] = React.useState(suggest)
  const [type, setType] = React.useState("consultation")
  const [equipment, setEquipment] = React.useState("")
  const [tried, setTried] = React.useState(false)
  const [refused, setRefused] = React.useState<string[]>([])
  const [failed, setFailed] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const n = number.trim()
  const isTaken = taken.has(n) || refused.includes(n)
  const error = tried && !n ? t("required") : n && isTaken ? t("taken", { n }) : undefined
  const confirm = async () => {
    setTried(true)
    if (!n || isTaken) return
    const items = equipment
      .split(/[,،]/)
      .map((x) => x.trim())
      .filter(Boolean)
    if (live) {
      setBusy(true)
      setFailed(false)
      const res = await addRoom(c.key, n, type as ApiRoomType, items)
      setBusy(false)
      if (!res.ok) {
        if (res.kind === "taken") setRefused((r) => [...r, n])
        else setFailed(true)
        return
      }
      onAdded()
    } else {
      const room: Room = { number: n, type: TYPES[type], status: "free", equipment: items.map((x) => ({ en: x, ar: x })) }
      updateClinic(c.key, (x) => ({ rooms: [...x.rooms, room], roomCount: x.rooms.length + 1 }))
    }
    onOpenChange(false)
    toast.success(t("toast", { n }), { description: t("toastText") })
  }
  return (
    <ResponsiveDialog
      open
      onOpenChange={onOpenChange}
      title={t("title")}
      description={t("text")}
      icon="add"
      width="sm:max-w-130"
      secondary={
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t("cancel")}
        </Button>
      }
      primary={
        <Button onClick={confirm} disabled={busy}>
          {t("confirm")}
        </Button>
      }
    >
      <div className="grid gap-4 md:grid-cols-2 md:gap-3">
        <Field label={t("number")} required error={error}>
          <Input inputMode="numeric" dir="ltr" value={number} onChange={(e) => setNumber(e.target.value.replace(/[^\dA-Za-z-]/g, ""))} />
        </Field>
        <Field label={t("type")}>
          {(p) => (
            <Select value={type} onValueChange={setType}>
              <SelectTrigger {...p} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.keys(TYPES).map((k) => (
                  <SelectItem key={k} value={k}>
                    {t(`types.${k}` as "types.consultation")}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          {t("failed")}
        </p>
      )}
      <Field label={t("equipment")}>
        <Input value={equipment} onChange={(e) => setEquipment(e.target.value)} placeholder={t("equipmentPh")} />
      </Field>
    </ResponsiveDialog>
  )
}
