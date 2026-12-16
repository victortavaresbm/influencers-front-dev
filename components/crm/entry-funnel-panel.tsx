"use client"

import { useEffect, useState } from "react"
import { apiErrorMessage } from "@/lib/api/errors"
import { getEntryFunnel, type EntryFunnel } from "@/lib/api/entry-funnel"
import { useApi } from "@/lib/api/use-api"
import { useI18n, type MessageKey } from "@/lib/i18n"

const SECTIONS = ["invitations", "applications", "onboardings", "links"] as const

// The Brand's counts per entry status. Only numbers, never a name; the sections
// overlap, so none is totalled.
export function EntryFunnelPanel({ version }: { version?: number }) {
  const { t } = useI18n()
  const { marcaId, request } = useApi()
  const [funnel, setFunnel] = useState<EntryFunnel | null>(null)
  const [error, setError] = useState<unknown>(null)

  useEffect(() => {
    if (!marcaId) return
    let cancelled = false
    getEntryFunnel(request).then(
      (result) => {
        if (cancelled) return
        setFunnel(result)
        setError(null)
      },
      (err: unknown) => {
        if (!cancelled) setError(err)
      }
    )
    return () => {
      cancelled = true
    }
  }, [marcaId, request, version])

  if (!marcaId) return null
  if (error) return <p role="alert" className="text-sm text-red-600">{apiErrorMessage(t, error)}</p>
  if (!funnel) return <p className="text-sm text-zinc-500">{t("crm.funnel.loading")}</p>
  return (
    <section aria-label={t("crm.funnel.title")} className="space-y-2">
      <h2 className="text-sm font-semibold text-zinc-900">{t("crm.funnel.title")}</h2>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {SECTIONS.map((section) => (
          <div key={section} className="rounded-lg border bg-white px-4 py-3">
            <p className="text-xs font-medium uppercase tracking-wide text-zinc-400">{t(`crm.funnel.${section}` as MessageKey)}</p>
            <dl className="mt-2 space-y-1">
              {Object.entries(funnel[section]).map(([status, count]) => (
                <div key={status} className="flex items-center justify-between text-sm">
                  <dt className="text-zinc-600">{t(`crm.funnel.${section}.${status}` as MessageKey)}</dt>
                  <dd className="font-medium text-zinc-900">{count}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
      <p className="text-xs text-zinc-400">{t("crm.funnel.note")}</p>
    </section>
  )
}
