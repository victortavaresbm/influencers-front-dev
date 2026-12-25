"use client"

import { useEffect, useState } from "react"
import { OwnPrizes } from "@/components/prizes/own-prizes"
import { CampaignRankingTable } from "@/components/campaigns/campaign-ranking"
import { Card } from "@/components/ui/card"
import { apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { loadCampaignRanking, loadOwnRanking, type OwnRankingLoad } from "@/lib/campaigns/creator-ranking"
import { showsPodium } from "@/lib/campaigns/prizes"
import { useI18n } from "@/lib/i18n"

// Where the Ranking comes from: the id of the own participation, or the
// Campaign, whose participation is found in the own list.
type Source = ({ participationId: string } | { campaignId: string }) & {
  // The standalone page says so on a 404; inside the Campaign page it stays silent.
  showHidden?: boolean
  // The page around already says when the Ranking closes.
  hideClosingNotice?: boolean
}

// The Ranking of a Campaign the Creator takes part in, or took part in. It
// shows the list with the own line in evidence; a 404 hides it silently.
export function OwnCampaignRanking(source: Source) {
  const { t } = useI18n()
  const { request } = useApi()
  const [load, setLoad] = useState<OwnRankingLoad | null>(null)
  const [error, setError] = useState<string | null>(null)
  const participationId = "participationId" in source ? source.participationId : null
  const campaignId = "campaignId" in source ? source.campaignId : null

  useEffect(() => {
    let cancelled = false
    const result = participationId ? loadOwnRanking(request, participationId) : loadCampaignRanking(request, campaignId ?? "")
    result
      .then((value) => {
        if (cancelled) return
        setLoad(value)
        setError(null)
      })
      .catch((err: unknown) => !cancelled && setError(apiErrorMessage(t, err)))
    return () => {
      cancelled = true
    }
    // t only formats the error.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request, participationId, campaignId])

  if (error) return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
  if (load === null) return <p className="text-sm text-zinc-500">{t("creatorCampaigns.ranking.loading")}</p>
  if (load.kind === "hidden") {
    return source.showHidden ? <p className="text-sm text-zinc-500">{t("creatorCampaigns.ranking.notIn")}</p> : null
  }
  return (
    <section className="space-y-3">
      <h2 className="text-sm font-semibold text-zinc-900">{t("creatorCampaigns.ranking.title")}</h2>
      {load.me ? (
        <Card className="border-zinc-900 p-4">
          <p className="text-sm font-semibold text-zinc-900">
            {t("creatorCampaigns.ranking.you", { pos: load.me.position, points: load.me.points.toLocaleString("pt-BR") })}
          </p>
        </Card>
      ) : null}
      <CampaignRankingTable view={load.view} hideClosingNotice={source.hideClosingNotice} />
      {showsPodium(load.view.status) ? <OwnPrizes participationId={load.participationId} /> : null}
    </section>
  )
}
