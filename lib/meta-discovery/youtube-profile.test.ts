import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { ApiError } from "../api/client"
import type { CreatorSummary } from "./api"
import { profileProblem, profilePath, youtubeCardView, youtubeProfileView, type YouTubeProfile } from "./youtube-profile"

const base: YouTubeProfile = {
  network: "youtube",
  id: "UC1",
  handle: "@canal",
  title: "Canal X",
  description: "Sobre",
  country: "BR",
  language: "pt",
  topics: ["Music"],
  createdAt: "2015-03-02T00:00:00Z",
  subscribers: 120000,
  views: 5_000_000,
  videoCount: 300,
  avgViews: 40000,
  engagementRate: 0.0412,
  engagementSource: "platform",
  hiddenLikesVideos: 0,
  recentVideos: [
    { id: "a", publishedAt: "2026-12-01T00:00:00Z", views: 1000, likes: 100, comments: 10 },
    { id: "b", publishedAt: "2026-11-20T00:00:00Z", views: 3000, likes: 300, comments: 30 },
  ],
}

describe("youtube profile view model", () => {
  it("formats engagement with platform label and averages", () => {
    const v = youtubeProfileView(base)
    assert.equal(v.engagement, "4,1%")
    assert.equal(v.engagementLabel, "calculado pela Plataforma")
    assert.equal(v.avgLikes, 200)
    assert.equal(v.avgComments, 20)
    assert.equal(v.avgViews, 40000)
  })

  it("shows hidden for hidden subscribers and counts hidden likes", () => {
    const v = youtubeProfileView({
      ...base,
      subscribers: undefined,
      subscribersHidden: true,
      hiddenLikesVideos: 1,
      recentVideos: [base.recentVideos[0], { id: "c", publishedAt: "2026-11-01T00:00:00Z", views: 500 }],
    })
    assert.equal(v.subscribers, "oculto")
    assert.equal(v.hiddenLikesNotice, "curtidas ocultas em 1 de 2 vídeos")
    assert.equal(v.avgLikes, 100)
  })

  it("has no hidden-likes notice when every video shows likes", () => {
    assert.equal(youtubeProfileView(base).hiddenLikesNotice, null)
  })

  it("has no averages when no video shows likes", () => {
    const v = youtubeProfileView({ ...base, recentVideos: [{ id: "c", publishedAt: "2026-11-01T00:00:00Z", views: 500 }], hiddenLikesVideos: 1 })
    assert.equal(v.avgLikes, null)
    assert.equal(v.avgComments, null)
  })

  it("has no audience, gender, age, email or verified fields", () => {
    const keys = Object.keys(youtubeProfileView(base)).join(" ")
    assert.doesNotMatch(keys, /audience|gender|ageBucket|email|verified/i)
  })

  it("links each video to youtube without the profile storing images", () => {
    const [first] = youtubeProfileView(base).videos
    assert.equal(first.url, "https://www.youtube.com/watch?v=a")
    assert.match(first.thumbnailUrl, /^https:\/\/i\.ytimg\.com\/vi\/a\//)
  })

  it("maps creator_not_found to channel not found message", () => {
    const p = profileProblem(new ApiError(404, "creator_not_found"), "UTC")
    assert.match(p!.message, /Canal não encontrado/)
    assert.match(p!.message, /Nada foi cobrado/)
  })

  it("falls back to the youtube search problems", () => {
    assert.equal(profileProblem(new ApiError(409, "youtube_not_connected"), "UTC")?.action, "settings")
    assert.equal(profileProblem(new ApiError(400, "other"), "UTC"), null)
  })

  it("asks the youtube profile by channel id and network", () => {
    assert.equal(profilePath("UC 1"), "/v1/social-listening/marca/creators/UC%201?network=youtube")
  })
})

describe("QA do YouTube: cartão, foto, nome e engajamento", () => {
  const summary: CreatorSummary = {
    id: "UC1", username: "@canal", displayName: "Canal X", pictureUrl: "https://yt3.ggpht.com/a", verified: false,
    country: "BR", category: "", followers: 0, badges: [], onboarded: false, network: "youtube",
    subscribers: 3700, views: 1_200_000, videoCount: 80, avgViews: 900, engagementRate: 0.037, topics: [],
  }

  it("mostra o nome do canal e o @handle; sem handle, só o nome", () => {
    const v = youtubeCardView(summary)
    assert.equal(v.name, "Canal X")
    assert.equal(v.handle, "@canal")
    assert.equal(v.pictureUrl, "https://yt3.ggpht.com/a")
    const noHandle = youtubeCardView({ ...summary, username: "Canal X" })
    assert.equal(noHandle.name, "Canal X")
    assert.equal(noHandle.handle, null)
    const old = youtubeCardView({ ...summary, displayName: undefined, username: "canal" })
    assert.equal(old.name, "canal")
    assert.equal(old.handle, null)
  })

  it("números no mesmo formato e engajamento com vírgula", () => {
    const v = youtubeCardView(summary)
    assert.equal(v.subscribers, "3,7\u00a0mil inscritos")
    assert.equal(v.views, "1,2\u00a0mi")
    assert.equal(v.engagement, "3,7%")
  })

  it("rótulo curto para engajamento ausente ou sem vídeos recentes", () => {
    assert.equal(youtubeCardView({ ...summary, engagementRate: undefined, avgViews: undefined }).engagement, "n/d")
    assert.equal(youtubeCardView({ ...summary, engagementRate: 0, avgViews: 0 }).engagement, "n/d")
  })

  it("canal sem vídeos recentes não mostra 0,0% no perfil", () => {
    const v = youtubeProfileView({ ...base, engagementRate: 0, avgViews: 0, recentVideos: [] })
    assert.equal(v.engagement, null)
    assert.equal(v.avgViews, null)
    assert.equal(v.noRecentVideos, "sem vídeos nos últimos 90 dias")
    assert.equal(youtubeProfileView(base).noRecentVideos, null)
  })

  it("perfil traz a foto do canal", () => {
    assert.equal(youtubeProfileView({ ...base, pictureUrl: "https://yt3.ggpht.com/b" }).pictureUrl, "https://yt3.ggpht.com/b")
    assert.equal(youtubeProfileView(base).pictureUrl, null)
  })

  it("cota grátis de perfis esgotada tem mensagem própria", () => {
    const p = profileProblem(new ApiError(403, "free_quota_exhausted", "x", {}))
    assert.match(p?.message ?? "", /cota grátis de perfis acabou/)
    assert.match(p?.message ?? "", /demonstração/)
  })
})
