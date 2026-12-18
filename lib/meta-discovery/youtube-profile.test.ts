import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { ApiError } from "../api/client"
import { profileProblem, profilePath, youtubeProfileView, type YouTubeProfile } from "./youtube-profile"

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
