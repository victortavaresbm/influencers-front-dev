"use client"

import { useEffect, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { applicationAnswers, type ApplicationAnswers } from "@/lib/api/application-forms"
import { apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { answerRows } from "@/lib/forms/application-review"
import { useI18n } from "@/lib/i18n"

// What the Creator answered in the application, next to the onboarding. It is
// personal data: kept in this component's state only.
export function ApplicationTab({ applicationId }: { applicationId: string }) {
  const { t } = useI18n()
  const { request } = useApi()
  const [detail, setDetail] = useState<ApplicationAnswers | null>(null)
  const [error, setError] = useState<unknown>(null)

  useEffect(() => {
    let cancelled = false
    applicationAnswers(request, applicationId).then(
      (next) => {
        if (!cancelled) setDetail(next)
      },
      (err: unknown) => {
        if (!cancelled) setError(err)
      }
    )
    return () => {
      cancelled = true
    }
  }, [request, applicationId])

  if (error) return <p role="alert" className="text-sm text-red-600">{apiErrorMessage(t, error)}</p>
  if (!detail) return <p className="text-sm text-zinc-500">{t("onboarding.loading")}</p>
  const rows = answerRows(detail, { yes: t("onboarding.form.yes"), no: t("onboarding.form.no"), empty: "—" })
  return (
    <div className="grid gap-4 text-sm">
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        <dt className="text-zinc-500">{t("onboarding.form.email")}</dt>
        <dd className="break-all">{detail.email || "—"}</dd>
        <dt className="text-zinc-500">{t("onboarding.form.phone")}</dt>
        <dd>{detail.phone || "—"}</dd>
        {Object.entries(detail.handles ?? {}).map(([network, handle]) => (
          <div key={network} className="contents">
            <dt className="text-zinc-500 capitalize">{network}</dt>
            <dd>{handle}</dd>
          </div>
        ))}
      </dl>
      {rows.length === 0 ? <p className="text-zinc-500">{t("onboarding.form.empty")}</p> : null}
      {rows.map((row) => (
        <div key={row.id}>
          <p className="text-xs text-zinc-500">{row.title}</p>
          {row.options.length > 0 ? (
            <div className="mt-1 flex flex-wrap gap-1">
              {row.options.map((option) => (
                <Badge key={option.label} variant={option.chosen ? "default" : "outline"}>{option.label}</Badge>
              ))}
            </div>
          ) : (
            <p className="mt-1 text-zinc-800">{row.text}</p>
          )}
        </div>
      ))}
    </div>
  )
}
