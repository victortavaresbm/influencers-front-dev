"use client"
import { useState } from "react"
import Link from "next/link"
import { Loader2 } from "lucide-react"
import { ChannelAvatar } from "@/components/meta-discovery/channel-avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { useApi } from "@/lib/api/use-api"
import { balanceOf, describeError, formatDateTime, formatNumber, type Balance, type CreatorSummary } from "@/lib/meta-discovery/api"
import { profileCost } from "@/lib/meta-discovery/network"
import { profileProblem, profilePath, youtubeCardView, youtubeProfileView, type YouTubeProfileResponse } from "@/lib/meta-discovery/youtube-profile"

type Err = { detail: string; action?: "settings" } | null

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-zinc-200 p-2">
      <p className="text-xs text-zinc-500">{label}</p>
      <p className="truncate font-medium text-zinc-900">{value}</p>
    </div>
  )
}

// A YouTube channel opened from the search. One paid action; there is no
// insights period on YouTube.
export function YouTubeProfilePanel({
  summary,
  onQuota,
  prices,
  onBalance,
}: {
  summary: CreatorSummary
  onQuota: boolean
  prices: Record<string, number>
  onBalance: (b: Balance) => void
}) {
  const { request } = useApi()
  const [res, setRes] = useState<YouTubeProfileResponse | null>(null)
  const [err, setErr] = useState<Err>(null)
  const [loading, setLoading] = useState(false)

  const open = async () => {
    setLoading(true)
    setErr(null)
    try {
      const next = await request<YouTubeProfileResponse>("GET", profilePath(summary.id))
      setRes(next)
      onBalance(balanceOf(next))
    } catch (e) {
      const problem = profileProblem(e)
      setErr(problem ? { detail: problem.message, action: problem.action } : { detail: describeError(e).detail })
    } finally {
      setLoading(false)
    }
  }

  const v = res && youtubeProfileView(res.creator)
  const card = youtubeCardView(summary)

  return (
    <div className="space-y-4 p-4">
      <SheetHeader className="p-0">
        <SheetTitle className="flex items-center gap-3">
          <ChannelAvatar url={card.pictureUrl ?? v?.pictureUrl ?? undefined} />
          <span className="min-w-0">
            <span className="block truncate">{card.name}</span>
            {(card.handle ?? v?.handle) && <span className="block truncate text-xs font-normal text-zinc-500">{card.handle ?? v?.handle}</span>}
          </span>
        </SheetTitle>
      </SheetHeader>

      {!res && (
        <Button onClick={open} disabled={loading}>
          {loading && <Loader2 className="animate-spin" />}
          Abrir perfil do canal ({profileCost(onQuota, prices)})
        </Button>
      )}
      {err && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          <p>{err.detail}</p>
          {err.action === "settings" && (
            <Link href="/settings" className="mt-1 inline-block underline">
              Ir para Configurações
            </Link>
          )}
        </div>
      )}

      {res && v && (
        <>
          <p className="text-xs text-zinc-500">
            {[v.country, v.language].filter(Boolean).join(" · ")}
            {v.createdAt && <> · criado em {formatDateTime(v.createdAt)}</>} · dados do YouTube de {formatDateTime(res.fetchedAt)}
          </p>
          {v.description && <p className="line-clamp-6 text-sm whitespace-pre-line text-zinc-700">{v.description}</p>}
          {!!v.topics.length && (
            <div className="flex flex-wrap gap-1">
              {v.topics.map((t) => (
                <Badge key={t} variant="outline">
                  {t}
                </Badge>
              ))}
            </div>
          )}
          <div className="grid grid-cols-3 gap-2">
            <Row label="Inscritos" value={v.subscribers} />
            <Row label="Views" value={v.views} />
            <Row label="Vídeos" value={v.videoCount} />
            <Row label="Views médios" value={v.avgViews === null ? "—" : formatNumber(v.avgViews)} />
            <Row label="Curtidas médias" value={v.avgLikes === null ? "—" : formatNumber(v.avgLikes)} />
            <Row label="Comentários médios" value={v.avgComments === null ? "—" : formatNumber(v.avgComments)} />
          </div>
          <div className="rounded-lg border border-zinc-200 p-3">
            <p className="text-xs text-zinc-500">Engajamento</p>
            {v.engagement === null ? (
              <p className="text-sm text-zinc-700">{v.noRecentVideos}</p>
            ) : (
              <p className="text-lg font-semibold text-zinc-900">
                {v.engagement} <span className="text-xs font-normal text-zinc-500">{v.engagementLabel}</span>
              </p>
            )}
            {v.hiddenLikesNotice && <p className="mt-1 text-xs text-amber-700">{v.hiddenLikesNotice}</p>}
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium text-zinc-900">Vídeos recentes</p>
            {v.videos.map((video) => (
              <a
                key={video.id}
                href={video.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-3 rounded-lg border border-zinc-200 p-2 hover:bg-zinc-50"
              >
                {/* Google's own URL, loaded straight from YouTube and never stored. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={video.thumbnailUrl} alt="" width={96} height={54} loading="lazy" className="h-[54px] w-24 shrink-0 rounded bg-zinc-200 object-cover" />
                <span className="min-w-0 text-xs text-zinc-600">
                  <span className="block">{formatDateTime(video.publishedAt)}</span>
                  <span className="block">
                    {formatNumber(video.views)} views · {video.likes === null ? "curtidas ocultas" : `${formatNumber(video.likes)} curtidas`}
                    {video.comments !== null && ` · ${formatNumber(video.comments)} comentários`}
                  </span>
                </span>
              </a>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
