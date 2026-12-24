"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { ArrowLeft, Pencil } from "lucide-react"
import { TopBar } from "@/components/layout/top-bar"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { CampaignCreators } from "@/components/campaigns/campaign-creators"
import { CampaignRanking } from "@/components/campaigns/campaign-ranking"
import { getCampaign, type CampaignView } from "@/lib/api/campaigns"
import { apiErrorCode, apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { statusFromApi } from "@/lib/campaigns/api-mapping"
import { showsRankingTab } from "@/lib/campaigns/campaign-ranking"
import { campaignHref } from "@/lib/campaigns/list"
import { formatDateRangeBR } from "@/lib/dates"
import { campaignStatusKey, useI18n } from "@/lib/i18n"

// Past these the Campaign takes no more decisions (409 campaign_read_only).
const READ_ONLY = ["FINISHED", "CANCELLED", "ARCHIVED"]

// A Campaign saved on the server. Only the Creators and Ranking tabs have real data so far;
// the prototype's tabs (content, performance, ROI) stay with demo Campaigns.
export function ServerCampaignDetail({ id }: { id: string }) {
  const { t } = useI18n()
  const { marcaId, request } = useApi()
  const [campaign, setCampaign] = useState<CampaignView | null>(null)
  const [error, setError] = useState<{ notFound: boolean; message: string } | null>(null)
  const [count, setCount] = useState(0)
  const onCount = useCallback((value: number) => setCount(value), [])

  useEffect(() => {
    if (!marcaId) return
    let cancelled = false
    getCampaign(request, id)
      .then((view) => !cancelled && setCampaign(view))
      .catch((err: unknown) => {
        if (cancelled) return
        setError({ notFound: apiErrorCode(err) === "campaign_not_found", message: apiErrorMessage(t, err) })
      })
    return () => {
      cancelled = true
    }
    // t only formats the error.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marcaId, request, id])

  const back = (
    <Link href="/campaigns">
      <Button variant="outline" size="sm" className="gap-1.5"><ArrowLeft size={14} /> Voltar</Button>
    </Link>
  )

  if (error || !campaign) {
    return (
      <div className="flex flex-col flex-1">
        <TopBar title="Campanha" leading={back} />
        <div className="p-6">
          {error ? (
            <p role="alert" className="text-sm text-zinc-500">{error.notFound ? t("pages.notFound") : error.message}</p>
          ) : (
            <p className="text-sm text-zinc-500">Carregando campanha…</p>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col flex-1">
      <TopBar
        title={campaign.name ?? "Campanha"}
        subtitle={formatDateRangeBR(campaign.startDate, campaign.endDate)}
        leading={back}
        actions={
          <div className="flex items-center gap-2">
            <Link href={campaignHref(campaign.id)}>
              <Button variant="outline" size="sm" className="gap-1.5"><Pencil size={14} /> Editar</Button>
            </Link>
            <span className="rounded-full bg-zinc-100 px-2.5 py-1 text-xs font-medium text-zinc-600">
              {t(campaignStatusKey(statusFromApi(campaign.status)))}
            </span>
          </div>
        }
      />
      <div className="p-6">
        <Tabs defaultValue="participants">
          <TabsList>
            <TabsTrigger value="participants">Creators ({count})</TabsTrigger>
            {showsRankingTab(campaign.status) ? <TabsTrigger value="ranking">Ranking</TabsTrigger> : null}
          </TabsList>
          <TabsContent value="participants" className="mt-4">
            <CampaignCreators campaignId={campaign.id} readOnly={READ_ONLY.includes(campaign.status)} onCount={onCount} />
          </TabsContent>
          {showsRankingTab(campaign.status) ? (
            <TabsContent value="ranking" className="mt-4">
              <CampaignRanking campaignId={campaign.id} campaignStatus={campaign.status} />
            </TabsContent>
          ) : null}
        </Tabs>
      </div>
    </div>
  )
}
