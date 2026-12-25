"use client"

import { useEffect, useState } from "react"
import { User } from "lucide-react"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { BrandPrizes } from "@/components/prizes/brand-prizes"
import { getBrandRanking } from "@/lib/api/campaign-ranking"
import { apiErrorMessage } from "@/lib/api/errors"
import { useApi } from "@/lib/api/use-api"
import { buildRankingView, type RankingView } from "@/lib/campaigns/campaign-ranking"
import { showsPodium } from "@/lib/campaigns/prizes"
import { useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("")
}

// The table alone: it takes what buildRankingView made, so the Creator's own
// screen can reuse it.
export function CampaignRankingTable({ view, hideClosingNotice = false }: { view: RankingView; hideClosingNotice?: boolean }) {
  const notice = hideClosingNotice && view.announcesClosing ? null : view.notice
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className="rounded-full bg-zinc-100 px-2.5 py-1 text-xs font-medium text-zinc-600">{view.statusLabel}</span>
        {notice ? <p className="text-sm text-zinc-600">{notice}</p> : null}
      </div>
      <div className="rounded-xl border border-zinc-200 overflow-x-auto bg-white">
        <table className="w-full table-fixed text-left">
          <thead>
            <tr className="bg-zinc-50">
              <th className="w-20 py-2.5 px-3 sm:px-4 text-xs font-medium text-zinc-500">Posição</th>
              <th className="py-2.5 px-3 sm:px-4 text-xs font-medium text-zinc-500">Creator</th>
              <th className="w-24 whitespace-nowrap py-2.5 px-3 sm:px-4 text-right text-xs font-medium text-zinc-500">Pontos</th>
            </tr>
          </thead>
          <tbody>
            {view.rows.length === 0 ? (
              <tr>
                <td colSpan={3} className="py-10 text-center text-sm text-zinc-400">Ninguém participa desta campanha ainda.</td>
              </tr>
            ) : (
              view.rows.map((row) => (
                <tr key={row.key} className={cn("border-t border-zinc-100", row.isMe && "bg-zinc-50")}>
                  <td className="py-2.5 px-3 sm:px-4 text-sm font-medium tabular-nums text-zinc-700">{row.position}º</td>
                  <td className="py-2.5 px-3 sm:px-4">
                    <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                      <Avatar size="sm" className="hidden sm:flex">
                        {row.photoUrl ? <AvatarImage src={row.photoUrl} alt="" /> : null}
                        <AvatarFallback>{row.named ? initials(row.name) : <User size={12} aria-hidden />}</AvatarFallback>
                      </Avatar>
                      <span className={cn("min-w-0 break-words text-sm", row.named ? "font-medium text-zinc-900" : "italic text-zinc-500")}>
                        {row.name}
                        {row.isMe ? " (você)" : ""}
                      </span>
                    </div>
                  </td>
                  <td className="whitespace-nowrap py-2.5 px-3 sm:px-4 text-right text-sm tabular-nums text-zinc-900">{row.points.toLocaleString("pt-BR")}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}

// The Ranking of one server Campaign, as the Marca sees it.
export function CampaignRanking({ campaignId, campaignStatus }: { campaignId: string; campaignStatus: string }) {
  const { t } = useI18n()
  const { marcaId, request } = useApi()
  const [view, setView] = useState<RankingView | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!marcaId) return
    let cancelled = false
    getBrandRanking(request, campaignId)
      .then((ranking) => {
        if (cancelled) return
        setView(buildRankingView(ranking, campaignStatus))
        setError(null)
      })
      .catch((err: unknown) => !cancelled && setError(apiErrorMessage(t, err)))
    return () => {
      cancelled = true
    }
    // t only formats the error.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marcaId, request, campaignId, campaignStatus])

  if (error) return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
  if (view === null) return <p className="text-sm text-zinc-500">Carregando ranking…</p>
  return (
    <div className="space-y-6">
      <CampaignRankingTable view={view} />
      {showsPodium(view.status) ? <BrandPrizes campaignId={campaignId} /> : null}
    </div>
  )
}
