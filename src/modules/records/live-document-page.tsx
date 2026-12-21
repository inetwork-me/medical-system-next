"use client"

import * as React from "react"
import { useLocale, useTranslations } from "next-intl"
import { useSearchParams } from "next/navigation"

import { cn } from "@/lib/utils"
import { ApiError, getDocument, getDocumentConsent, recordDocumentExport, signDocument, type ApiDocument, type ApiDocumentKind } from "@/lib/api"
import { Link } from "@/i18n/navigation"
import { formatDate, useDates } from "@/i18n/dates"
import { pdfDocument, type PdfBlock } from "@/lib/export/pdf"
import { saveBlob } from "@/lib/export/files"
import { Unavailable } from "@/components/auth/parts"
import { ActionMenu } from "@/components/ds/action-menu"
import { Icon } from "@/components/ds/icon"
import { EmptyState, SkeletonCard } from "@/components/ds/states"
import { toast } from "@/components/ds/toast"
import { PageTitle } from "@/components/shell/page-title"
import { PageContainer, PageHeader } from "@/components/shell/page"
import { Button } from "@/components/ui/button"
import { DOCUMENTS_HREF } from "./href"
import { DocStatusBadge, Latin, Strip } from "./parts"

/*
 * Records > Document page on the API (REC-10): one sick leave, referral or medical report, from one read of
 * GET /api/records/documents/{no}. The server writes the "opened" access-log entry. Sign and send only signs: sending by SMS or
 * a secure link, the Seha reference and the verify page are not connected, so those controls say so. Download PDF builds the file
 * here and the API records the download.
 */

type State = { kind: "loading" } | { kind: "ready"; doc: ApiDocument } | { kind: "notFound" } | { kind: "noAccess" } | { kind: "error" }

const KIND_KEY: Record<ApiDocumentKind, "sickLeave" | "referral" | "report"> = { sick_leave: "sickLeave", referral: "referral", report: "report" }

function useDocumentPage(no: string) {
  const [state, setState] = React.useState<{ no: string; attempt: number; value: State }>({ no: "", attempt: -1, value: { kind: "loading" } })
  const [attempt, setAttempt] = React.useState(0)
  React.useEffect(() => {
    if (!no) return
    const ctl = new AbortController()
    getDocument(no, ctl.signal)
      .then((res) => setState({ no, attempt, value: { kind: "ready", doc: res.data } }))
      .catch((e: unknown) => {
        if (ctl.signal.aborted) return
        if (e instanceof ApiError && e.status === 401) return
        const kind = e instanceof ApiError && e.status === 404 ? "notFound" : e instanceof ApiError && e.status === 403 ? "noAccess" : "error"
        setState({ no, attempt, value: { kind } })
      })
    return () => ctl.abort()
  }, [no, attempt])
  const value: State = !no ? { kind: "notFound" } : state.no === no && state.attempt === attempt ? state.value : { kind: "loading" }
  const put = React.useCallback((doc: ApiDocument) => setState((s) => ({ ...s, no: doc.no, value: { kind: "ready", doc } })), [])
  return { state: value, put, reload: () => setAttempt((n) => n + 1) }
}

const CLOCK = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, numberingSystem: "latn", timeZone: "Asia/Riyadh" })
/** 14:05 in the clinic's time zone. */
const clock = (iso: string) => CLOCK.format(new Date(iso))

/** A name or text in the page language. */
function useBi() {
  const locale = useLocale()
  return (en: string | null | undefined, ar: string | null | undefined) => (locale === "ar" ? (ar ?? en ?? "") : (en ?? ar ?? ""))
}

/* ------------------------------------------------------------------ download */

/** Download PDF: the file is built in the browser; the API records the download first, so no file leaves without a log entry. */
function useDownload() {
  const t = useTranslations("records.doc")
  const tk = useTranslations("records.kind")
  const tl = useTranslations("records.doc.live")
  const bi = useBi()
  const locale = useLocale()
  return async (d: ApiDocument) => {
    const name = `${d.no}.pdf`
    const clinic = bi(d.center.clinic_en, d.center.clinic_ar)
    const sections = d.sections.map((s): PdfBlock => ({ kind: "note", text: `${sectionLabel(t, s.key)}: ${s.text}` }))
    const blocks: PdfBlock[] = [
      { kind: "brand", title: bi(d.center.name_en, d.center.name_ar), subtitle: [clinic, d.center.cr ? `CR ${d.center.cr}` : "", bi(d.center.city_en, d.center.city_ar)].filter(Boolean).join(" · ") },
      { kind: "title", text: tk(KIND_KEY[d.kind]) },
      d.status === "draft"
        ? { kind: "meta", text: d.no }
        : { kind: "meta", text: locale === "ar" ? `${t("dateLine", { date: formatDate(d.issued_at, locale, { withSecond: true }) })} · ${d.no}` : `${d.no} · ${t("dateLine", { date: formatDate(d.issued_at, locale, { withSecond: true }) })}` },
      { kind: "kv", rows: [[t("patient"), bi(d.patient.name_en, d.patient.name_ar)], [t("mrn"), d.patient.mrn]] },
      ...sections,
      { kind: "note", text: t(d.kind === "report" ? "onlyAgreedReport" : "onlyAgreed") },
    ]
    const run = async () => {
      try {
        // The download is recorded first: if the log fails, nothing is handed out.
        await recordDocumentExport(d.no)
      } catch {
        toast.error(tl("exportNotLogged"), { description: tl("exportNotLoggedText"), retry: () => void run() })
        return
      }
      try {
        saveBlob(await pdfDocument(blocks, { dir: locale === "ar" ? "rtl" : "ltr", title: name }), name)
        toast.success(t("pdfToast"), { description: t("pdfToastText") })
      } catch {
        toast.error(t("pdfFailed"), { description: t("pdfFailedText"), retry: () => void run() })
      }
    }
    await run()
  }
}

function sectionLabel(t: ReturnType<typeof useTranslations<"records.doc">>, key: string): string {
  return t.has(`section.${key}` as never) ? t(`section.${key}` as never) : key
}

/* ------------------------------------------------------------------ paper */

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm text-foreground">{children}</dd>
    </div>
  )
}

function LivePaper({ d }: { d: ApiDocument }) {
  const t = useTranslations("records.doc")
  const tk = useTranslations("records.kind")
  const tb = useTranslations("records.banner")
  const tc = useTranslations("common.availability")
  const bi = useBi()
  const locale = useLocale()
  const dates = useDates()
  const draft = d.status === "draft"
  const issued = draft ? t("draftLine", { no: d.no }) : t("dateLine", { date: formatDate(d.issued_at, locale, { withSecond: true }) })
  const sex = d.patient.gender ? (d.patient.gender.toLowerCase().startsWith("f") ? "f" : "m") : null
  const clinic = bi(d.center.clinic_en, d.center.clinic_ar)
  const leave = d.sick_leave
  const ref = d.referral
  return (
    <article aria-label={tk(KIND_KEY[d.kind])} className="@container/paper flex flex-col gap-5 rounded-xl border bg-card p-5 shadow-sm @2xl/paper:p-9">
      <header className="flex items-start gap-3 border-b pb-5">
        <span aria-hidden className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
          <Icon name="document-text" size={22} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-lg font-semibold text-foreground">{bi(d.center.name_en, d.center.name_ar)}</span>
          <span className="text-xs text-muted-foreground">
            {clinic && <>{clinic} · </>}
            {d.center.cr && (
              <>
                {t("cr")} <Latin>{d.center.cr}</Latin> ·{" "}
              </>
            )}
            {bi(d.center.city_en, d.center.city_ar)}
          </span>
        </div>
        {!draft && (
          <div className="hidden max-w-32 flex-col items-center gap-1.5 text-center @lg/paper:flex">
            <span className="text-xs text-muted-foreground">{t("verify")}</span>
            <span className="text-xs text-muted-foreground">{tc("notAvailable")}</span>
          </div>
        )}
      </header>

      <div className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 className="text-xl font-semibold text-foreground">{tk(KIND_KEY[d.kind])}</h2>
          <p className="text-xs text-muted-foreground">
            <bdi>
              {draft ? (
                issued
              ) : locale === "ar" ? (
                <>
                  {issued} · <Latin>{d.no}</Latin>
                </>
              ) : (
                <>
                  <Latin>{d.no}</Latin> · {issued}
                </>
              )}
            </bdi>
          </p>
        </div>
        <DocStatusBadge status={d.status} />
      </div>

      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 @xl/paper:grid-cols-3">
        <Info label={t("patient")}>{bi(d.patient.name_en, d.patient.name_ar)}</Info>
        <Info label={t("mrn")}>
          <Latin>{d.patient.mrn}</Latin>
        </Info>
        {d.patient.age !== null && sex && <Info label={t("age")}>{t("ageValue", { age: d.patient.age, sex: tb(`sex.${sex}`) })}</Info>}
        {d.for && <Info label={t("for")}>{bi(d.for.en, d.for.ar)}</Info>}
        {d.visit && (
          <Info label={t("visit")}>
            {d.visit.at ? dates.short(d.visit.at) : ""}
            {d.visit.at && bi(d.visit.clinic_en, d.visit.clinic_ar) ? " · " : ""}
            {bi(d.visit.clinic_en, d.visit.clinic_ar)}
          </Info>
        )}
        {d.doctor && <Info label={t("doctor")}>{bi(d.doctor.name_en, d.doctor.name_ar)}</Info>}
        {leave && (
          <>
            {leave.from && <Info label={t("leaveFrom")}>{formatDate(leave.from, locale, { withSecond: true })}</Info>}
            {leave.days !== null && <Info label={t("leaveDays")}>{t("days", { n: leave.days })}</Info>}
            <Info label={t("sehaRef")}>{leave.seha_ref ? <Latin>{leave.seha_ref}</Latin> : <span className="text-muted-foreground">{tc("thirdParty")}</span>}</Info>
            {leave.works_in && <Info label={t("worksIn")}>{t(`sector.${leave.works_in}`)}</Info>}
          </>
        )}
        {ref && (
          <>
            {(ref.to_en || ref.to_ar) && <Info label={t("referTo")}>{bi(ref.to_en, ref.to_ar)}</Info>}
            {ref.doctor && <Info label={t("referDoctor")}>{ref.doctor}</Info>}
            {ref.soon && <Info label={t("howSoon")}>{t(`soon.${ref.soon}`)}</Info>}
          </>
        )}
      </dl>

      {leave && !leave.show_diagnosis && (
        <Strip tone="info" icon="eye-slash">
          {t("diagnosisHidden")}
        </Strip>
      )}

      {d.sections.map((s) => (
        <div key={s.key} className="flex flex-col gap-1.5">
          <span className="text-xs text-muted-foreground">{sectionLabel(t, s.key)}</span>
          <p className="text-sm text-foreground">{s.text}</p>
        </div>
      ))}
      {ref?.attach && <p className="text-xs text-muted-foreground">{t("attached")}</p>}

      {d.signed_at && d.doctor && (
        <div className="flex items-end gap-4 pt-2">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-sm text-foreground">{bi(d.doctor.name_en, d.doctor.name_ar)}</span>
            <span className="text-xs text-muted-foreground">
              {bi(d.doctor.title_en, d.doctor.title_ar)}
              {d.doctor.scfhs && (
                <>
                  {d.doctor.title_en || d.doctor.title_ar ? " · " : ""}
                  {t("scfhs")} <Latin>{d.doctor.scfhs}</Latin>
                </>
              )}
            </span>
            <span className="text-xs text-muted-foreground">
              {t("signedLine", { date: formatDate(d.signed_at, locale, { withSecond: true }) })} <span className="tabular-nums">{clock(d.signed_at)}</span>
            </span>
          </div>
          <span aria-hidden className="inline-flex size-[88px] shrink-0 items-center justify-center rounded-full border-2 border-primary/70 text-center text-xs text-primary">
            {bi(d.center.short_en, d.center.short_ar)}
          </span>
        </div>
      )}

      <footer className="flex flex-col gap-1 text-xs text-muted-foreground">
        <span>{t(d.kind === "report" ? "onlyAgreedReport" : "onlyAgreed")}</span>
      </footer>
    </article>
  )
}

/* ------------------------------------------------------------------ side */

function SideCard({ title, subtitle, children, id }: { title: string; subtitle?: string; children: React.ReactNode; id: string }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3 rounded-xl border bg-card p-5">
      <header className="flex flex-col gap-1">
        <h2 id={id} className="text-lg font-semibold text-foreground">
          {title}
        </h2>
        {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
      </header>
      {children}
    </section>
  )
}

function LiveSide({ d, onConsent, consentBusy }: { d: ApiDocument; onConsent: () => void; consentBusy: boolean }) {
  const t = useTranslations("records.doc")
  const tc = useTranslations("common.availability")
  const bi = useBi()
  const dates = useDates()
  const rows: [React.ReactNode, React.ReactNode, string?][] = d.shares.map((s) => [
    s.to === "patient" ? t("thePatientCap") : bi(s.name_en, s.name_ar),
    <span key="v" className="flex flex-col">
      <span>{s.channel === "sms" ? (s.opened_at ? t("smsOpened", { time: clock(s.opened_at) }) : t("smsSent")) : s.expires_at ? t("linkExpires", { date: dates.dayMonth(s.expires_at) }) : t("link")}</span>
      <span className="text-xs text-muted-foreground">{tc("thirdParty")}</span>
    </span>,
    s.channel === "sms" && s.opened_at ? "text-success" : undefined,
  ])
  if (d.status !== "draft") rows.push([t("verified"), tc("notAvailable")])
  return (
    <div className="flex flex-col gap-4">
      <SideCard id="doc-shared" title={t("sharedWith")} subtitle={d.consent ? t("agreedOn", { date: dates.dayMonth(d.consent.signed_at) }) : undefined}>
        {d.shares.length ? (
          <dl className="flex flex-col">
            {rows.map(([k, v, cls], i) => (
              <div key={i} className="flex items-start gap-3 border-b py-3.5 last:border-b-0">
                <dt className="w-[130px] shrink-0 pt-0.5 text-xs text-muted-foreground">{k}</dt>
                <dd className={cn("min-w-0 flex-1 text-sm text-foreground", cls)}>{v}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="text-sm text-muted-foreground">{t("notShared")}</p>
        )}
      </SideCard>
      {d.consent && (
        <SideCard id="doc-consent" title={t("consent")}>
          <div className="flex items-center gap-3 py-2">
            <span aria-hidden className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground">
              <Icon name="document-text" size={20} />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-sm text-foreground">{t("consentSigned")}</span>
              <span className="text-xs text-muted-foreground">{t(d.consent.via === "nafath" ? "consentNafath" : "consentForm", { date: dates.dayMonth(d.consent.signed_at) })}</span>
              {d.consent.via === "nafath" && <span className="text-xs text-muted-foreground">{tc("thirdParty")}</span>}
            </span>
            {d.consent.has_file ? (
              <Button variant="ghost" size="icon" onClick={onConsent} disabled={consentBusy} aria-label={t("downloadConsent")}>
                <Icon name="document-download" size={24} />
              </Button>
            ) : (
              <Unavailable reason="notAvailable" className="w-28 shrink-0">
                <Button variant="ghost" size="icon" disabled aria-label={t("downloadConsent")}>
                  <Icon name="document-download" size={24} />
                </Button>
              </Unavailable>
            )}
          </div>
        </SideCard>
      )}
      {d.history.length > 0 && (
        <SideCard id="doc-history" title={t("history")}>
          <ol className="flex flex-col gap-3 py-1">
            {d.history.map((h, i) => (
              <li key={i} className="flex gap-4 text-xs">
                <span className="w-10 shrink-0 text-muted-foreground tabular-nums">{clock(h.at)}</span>
                <span className="text-foreground">{bi(h.text_en, h.text_ar)}</span>
              </li>
            ))}
          </ol>
        </SideCard>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ page */

export function LiveDocumentPage() {
  const t = useTranslations("records.doc")
  const tl = useTranslations("records.doc.live")
  const tk = useTranslations("records.kind")
  const tn = useTranslations("shell.nav")
  const tt = useTranslations("shell.tabs.records")
  const bi = useBi()
  const no = useSearchParams().get("no") ?? ""
  const { state, put, reload } = useDocumentPage(no)
  const download = useDownload()
  const [busy, setBusy] = React.useState(false)
  const [consentBusy, setConsentBusy] = React.useState(false)
  const d = state.kind === "ready" ? state.doc : null

  const sign = async () => {
    if (!d || busy) return
    setBusy(true)
    try {
      const res = await signDocument(d.no)
      put(res.data)
      toast.success(tl("signed"), { description: tl("signedText") })
    } catch (e) {
      const text = e instanceof ApiError && e.status === 409 ? tl("alreadySigned") : e instanceof ApiError && e.status === 422 ? tl("pinNeeded") : tl("signFailedText")
      toast.error(tl("signFailed"), { description: text, retry: () => void sign() })
      if (e instanceof ApiError && e.status === 409) reload()
    } finally {
      setBusy(false)
    }
  }

  const consent = async () => {
    if (!d || consentBusy) return
    setConsentBusy(true)
    try {
      saveBlob(await getDocumentConsent(d.no), `${d.no}-consent.pdf`)
      toast.success(t("pdfToast"), { description: t("pdfToastText") })
    } catch {
      toast.error(t("pdfFailed"), { description: t("pdfFailedText"), retry: () => void consent() })
    } finally {
      setConsentBusy(false)
    }
  }

  if (state.kind === "loading") {
    return (
      <PageContainer>
        <div className="grid gap-4 @[66rem]/dp:grid-cols-[minmax(0,1fr)_360px]">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      </PageContainer>
    )
  }
  if (state.kind === "notFound") {
    return (
      <PageContainer>
        <div className="rounded-xl border bg-card">
          <EmptyState
            icon="document-text"
            title={t("notFound")}
            description={t("notFoundText")}
            className="py-16"
            actions={
              <Button variant="outline" asChild>
                <Link href={DOCUMENTS_HREF}>
                  <Icon name="arrow-left" size={16} />
                  {t("backToList")}
                </Link>
              </Button>
            }
          />
        </div>
      </PageContainer>
    )
  }
  if (state.kind !== "ready" || !d) {
    return (
      <PageContainer>
        <div className="rounded-xl border bg-card">
          <EmptyState
            icon="danger"
            title={state.kind === "noAccess" ? tl("noAccess") : tl("loadFailed")}
            description={state.kind === "noAccess" ? tl("noAccessText") : tl("loadFailedText")}
            className="py-16"
            actions={
              state.kind === "error" ? (
                <Button variant="outline" onClick={reload}>
                  {tl("retry")}
                </Button>
              ) : undefined
            }
          />
        </div>
      </PageContainer>
    )
  }

  const draft = d.status === "draft"
  const actions = (
    <>
      <Button variant="outline" onClick={() => void download(d)}>
        <Icon name="document-download" size={24} />
        {t("download")}
      </Button>
      {draft && d.can.sign && (
        <Button onClick={() => void sign()} disabled={busy}>
          <Icon name="send-2" size={20} />
          {t("signSend")}
        </Button>
      )}
      {!draft && d.can.resend && (
        <Unavailable reason="thirdParty" className="w-auto">
          <Button disabled>
            <Icon name="send-2" size={20} />
            {t("sendAgain")}
          </Button>
        </Unavailable>
      )}
    </>
  )

  return (
    <>
      <PageTitle
        title={t("title", { no: d.no, name: bi(d.patient.name_en, d.patient.name_ar) })}
        crumbs={[
          { label: tn("records"), href: "/records" },
          { label: tt("documents"), href: DOCUMENTS_HREF },
        ]}
        back={DOCUMENTS_HREF}
      />
      <div data-mobile-page-bar className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card px-3 md:hidden">
        <Button variant="ghost" size="icon" asChild>
          <Link href={DOCUMENTS_HREF} aria-label={t("back")}>
            <Icon name="arrow-left" size={24} />
          </Link>
        </Button>
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{tk(KIND_KEY[d.kind])}</h1>
        <ActionMenu
          title={d.no}
          trigger={
            <Button variant="ghost" size="icon" aria-label={t("more")}>
              <Icon name="more" size={20} />
            </Button>
          }
          groups={[[{ key: "print", icon: "printer", label: t("print"), onSelect: () => window.print() }]]}
        />
      </div>
      <PageContainer className="@container/dp">
        <PageHeader actions={actions} />
        <div className="grid gap-4 @[66rem]/dp:grid-cols-[minmax(0,1fr)_360px] @[66rem]/dp:items-start @[66rem]/dp:gap-6">
          <LivePaper d={d} />
          <LiveSide d={d} onConsent={() => void consent()} consentBusy={consentBusy} />
        </div>
      </PageContainer>
    </>
  )
}
