// The YouTube channel profile of the Creators Search: the response type, the
// view model the panel shows and the problems of opening a channel. Pure.
import { ApiError } from "../api/client"
import { SL, formatNumber, type Charged } from "./api"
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

export function youtubeProfileView(p: YouTubeProfile) {
  const videos = p.recentVideos ?? []
  return {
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
    avgViews: p.avgViews,
    avgLikes: mean(videos.flatMap((v) => (v.likes === undefined ? [] : [v.likes]))),
    avgComments: mean(videos.flatMap((v) => (v.comments === undefined ? [] : [v.comments]))),
    engagement: `${(p.engagementRate * 100).toFixed(1).replace(".", ",")}%`,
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
  return searchProblem(err, timeZone)
}
