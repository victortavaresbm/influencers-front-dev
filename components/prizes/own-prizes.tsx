"use client"

import { useEffect, useState } from "react"
import { apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { loadOwnPodium, type PodiumPositionView, type PrizeItemView } from "@/lib/campaigns/prizes"
import { useI18n } from "@/lib/i18n"
import { PodiumList, PrizeInfo, PrizeStatusBadge } from "./podium"

// What the Creator won in the Campaign of a participation, and where each
// Prêmio stands. The caller renders it only once the Ranking is closed; an
// empty answer (nothing won) hides it.
export function OwnPrizes({ participationId }: { participationId: string }) {
  const { t } = useI18n()
  const { request } = useApi()
  const [podium, setPodium] = useState<PodiumPositionView<PrizeItemView>[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    loadOwnPodium(request, participationId)
      .then((value) => {
        if (cancelled) return
        setPodium(value)
        setError(null)
      })
      .catch((err: unknown) => !cancelled && setError(apiErrorMessage(t, err)))
    return () => {
      cancelled = true
    }
    // t only formats the error.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request, participationId])

  if (error) return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
  if (podium === null) return <p className="text-sm text-zinc-500">{t("prizes.loading")}</p>
  if (podium.length === 0) return null
  return (
    <section className="space-y-3">
      <h2 className="text-sm font-semibold text-zinc-900">{t("prizes.own.title")}</h2>
      <PodiumList
        podium={podium}
        renderItem={(item) => (
          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <PrizeInfo item={item} />
              <PrizeStatusBadge item={item} />
            </div>
            {item.kind === "CASH" ? <p className="text-xs text-zinc-500">{t("prizes.own.cashNote")}</p> : null}
          </div>
        )}
      />
    </section>
  )
}
