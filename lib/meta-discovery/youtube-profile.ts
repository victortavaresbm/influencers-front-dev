// The YouTube channel profile of the Creators Search: the response type, the
// view model the panel shows and the problems of opening a channel. Pure.
import { ApiError } from "../api/client"
import { DEMO_INVITE, FREE_QUOTA_EXHAUSTED, SL, formatNumber, type Charged, type CreatorSummary } from "./api"
import { searchProblem, type SearchProblem } from "./network"

export interface YouTubeVideo {
  id: string
  publishedAt: string
  views: number
  likes?: number
  comments?: number
  duration?: string
}

export interface YouTubeProfile {
  network: "youtube"
  id: string
  handle?: string
  pictureUrl?: string
  title: string
  description?: string
  country?: string
  language?: string
  topics: string[]
  createdAt?: string
  subscribers?: number
  subscribersHidden?: boolean
  views: number
  videoCount: number
  avgViews: number
  engagementRate: number
  engagementSource: "platform"
  hiddenLikesVideos: number
  recentVideos: YouTubeVideo[]
}

export interface YouTubeProfileResponse extends Charged {
  creator: YouTubeProfile
  fetchedAt: string
}

export function profilePath(channelId: string) {
  return `${SL}/creators/${encodeURIComponent(channelId)}?network=youtube`
}

const mean = (values: number[]) => (values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null)

const percent = (rate: number) => `${(rate * 100).toFixed(1).replace(".", ",")}%`

// A channel card of the search: the title, the @handle (absent when the
// channel has none and username repeats the title), and numbers in one format.
export function youtubeCardView(c: CreatorSummary) {
  const name = c.displayName || c.username
  const hasHandle = !!c.displayName && c.username !== c.displayName
  const noData = c.engagementRate === undefined || (c.engagementRate === 0 && !c.avgViews)
  return {
    name,
    handle: hasHandle ? c.username : null,
    pictureUrl: c.pictureUrl || undefined,
    subscribers: c.subscribersHidden || c.subscribers === undefined ? "Inscritos ocultos" : `${formatNumber(c.subscribers)} inscritos`,
    views: c.views !== undefined ? formatNumber(c.views) : "—",
    videoCount: c.videoCount !== undefined ? formatNumber(c.videoCount) : "—",
    engagement: noData ? "n/d" : percent(c.engagementRate!),
    avgViews: c.avgViews !== undefined ? formatNumber(c.avgViews) : null,
  }
}

export function youtubeProfileView(p: YouTubeProfile) {
  const videos = p.recentVideos ?? []
  const noVideos = videos.length === 0
  return {
    pictureUrl: p.pictureUrl || null,
    noRecentVideos: noVideos ? "sem vídeos nos últimos 90 dias" : null,
    title: p.title,
    handle: p.handle ?? null,
    description: p.description ?? "",
    country: p.country || null,
    language: p.language || null,
    topics: p.topics ?? [],
    createdAt: p.createdAt ?? null,
    subscribers: p.subscribersHidden || p.subscribers === undefined ? "oculto" : formatNumber(p.subscribers),
    views: formatNumber(p.views),
    videoCount: formatNumber(p.videoCount),
    avgViews: noVideos ? null : p.avgViews,
    avgLikes: mean(videos.flatMap((v) => (v.likes === undefined ? [] : [v.likes]))),
    avgComments: mean(videos.flatMap((v) => (v.comments === undefined ? [] : [v.comments]))),
    engagement: noVideos ? null : percent(p.engagementRate),
    engagementLabel: "calculado pela Plataforma",
    hiddenLikesNotice: p.hiddenLikesVideos > 0 ? `curtidas ocultas em ${p.hiddenLikesVideos} de ${videos.length} vídeos` : null,
    // Google's own URLs: the thumbnail loads from YouTube, never stored here.
    videos: videos.map((v) => ({
      id: v.id,
      publishedAt: v.publishedAt,
      views: v.views,
      likes: v.likes ?? null,
      comments: v.comments ?? null,
      url: `https://www.youtube.com/watch?v=${encodeURIComponent(v.id)}`,
      thumbnailUrl: `https://i.ytimg.com/vi/${encodeURIComponent(v.id)}/mqdefault.jpg`,
    })),
  }
}

export function profileProblem(err: unknown, timeZone?: string): SearchProblem | null {
  if (err instanceof ApiError && err.code === "creator_not_found") {
    return { message: "Canal não encontrado: ele foi apagado ou ficou privado. Nada foi cobrado." }
  }
  if (err instanceof ApiError && err.code === FREE_QUOTA_EXHAUSTED) {
    return { message: `A cota grátis de perfis acabou. ${DEMO_INVITE.replace("A cota grátis acabou. ", "")}` }
  }
  return searchProblem(err, timeZone)
}
