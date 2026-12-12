"use client"

import { useEffect, useState } from "react"
import { Card } from "@/components/ui/card"
import { FunnelChart, ScoreRing, SeriesChart, ShareCard } from "@/components/forms/leads/performance-charts"
import { getApplicationFormPerformance, type ApplicationFormPerformance } from "@/lib/api/application-forms"
import { apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { formatDateBR } from "@/lib/dates"
import { presentPerformance } from "@/lib/forms/form-performance"
import { formatDuration } from "@/lib/forms/leads"
import { useI18n, type MessageKey } from "@/lib/i18n"
import type { ApplicationForm } from "@/lib/mock-data/forms"

const DEVICE_KEY: Record<"mobile" | "tablet" | "desktop", MessageKey> = {
  mobile: "forms.leads.mobile",
  tablet: "forms.leads.tablet",
  desktop: "forms.leads.desktop",
}

// The last 30 days identity counts by default: counts only, no person.
export function RemotePerformance({ form }: { form: ApplicationForm }) {
  const { t, locale } = useI18n()
  const api = useApi()
  const [perf, setPerf] = useState<ApplicationFormPerformance | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    getApplicationFormPerformance(api.request, form.id)
      .then((result) => {
        if (cancelled) return
        setPerf(result)
        setError(null)
      })
      .catch((err) => !cancelled && setError(apiErrorMessage(t, err)))
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api.request, form.id])

  const view = presentPerformance(perf, form.site?.pages ?? [], t("forms.leads.noUtm"))
  const rate = perf && perf.started > 0 ? Math.round(perf.completionRate * 100) : 0

  return (
    <div className="space-y-4">
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      {perf ? (
        <p className="text-xs text-zinc-500">
          {t("forms.leads.period", { from: formatDateBR(perf.from), to: formatDateBR(perf.to) })}
        </p>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label={t("forms.leads.visitors")} value={view.metrics.visitors} />
        <Metric label={t("forms.leads.started")} value={view.metrics.started} />
        <Metric label={t("forms.leads.submitted")} value={view.metrics.submitted} />
        <Metric label={t("forms.leads.avgTime")} value={view.avgMs == null ? "—" : formatDuration(view.avgMs)} />
      </div>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.2fr)_280px]">
        <FunnelChart
          title={t("forms.leads.performance")}
          steps={view.funnel}
          rateLabel={(pct) => t("forms.leads.ofStart", { pct })}
        />
        <ScoreRing label={t("forms.leads.completionRate")} value={rate} display={view.metrics.completion} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <ShareCard
          title={t("forms.leads.devices")}
          empty={t("forms.leads.noShare")}
          rows={view.devices.map((row) => ({ label: t(DEVICE_KEY[row.device]), count: row.count }))}
        />
        <ShareCard
          title={t("forms.leads.sources")}
          empty={t("forms.leads.noShare")}
          rows={view.sources.map((row) => ({
            label: t(row.source === "link" ? "forms.leads.sourceLink" : "forms.leads.sourceCampaign"),
            count: row.count,
          }))}
        />
        <ShareCard title={t("forms.leads.utm")} empty={t("forms.leads.noShare")} rows={view.utms} />
      </div>
      <SeriesChart
        title={t("forms.leads.timeline")}
        points={view.timeline}
        locale={locale}
        empty={t("forms.leads.noShare")}
        labels={{
          visitors: t("forms.leads.visitors"),
          responses: t("forms.leads.started"),
          leads: t("forms.leads.submitted"),
        }}
      />
    </div>
  )
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <Card className="gap-1 p-4">
      <p className="text-xs text-zinc-500">{label}</p>
      <p className="text-2xl font-semibold tracking-tight text-zinc-900 tabular-nums">{value}</p>
    </Card>
  )
}
