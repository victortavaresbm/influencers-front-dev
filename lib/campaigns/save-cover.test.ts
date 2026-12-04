import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { ApiError, buildRequest, type HttpMethod } from "../api/client"
import type { CampaignView } from "../api/campaigns"
import type { WizardDraft } from "../stores/campaigns"
import { saveCover } from "./save-cover"

const ID = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b"
const draft: WizardDraft = { name: "Black Friday", strategy: "vendas", visibility: "publica" }
const image = new Blob([new Uint8Array(300 * 1024)], { type: "image/jpeg" })

type Call = { method: HttpMethod; path: string; body?: unknown }

function fakeRequest(answers: Array<unknown | ApiError>) {
  const calls: Call[] = []
  const request = async <T,>(method: HttpMethod, path: string, body?: unknown): Promise<T> => {
    calls.push({ method, path, body })
    const answer = answers.shift()
    if (answer instanceof ApiError) throw answer
    return answer as T
  }
  return { calls, request }
}

function view(version: number): CampaignView {
  return { id: ID, status: "DRAFT", updatedAt: "2026-12-03T12:00:00Z", version, name: "Black Friday" }
}

describe("uploadCover", () => {
  it("sends the cropped JPEG as binary and stores the returned coverUrl", async () => {
    const { calls, request } = fakeRequest([{ coverUrl: "https://cdn.example/c1.jpg", version: 4 }])

    const result = await saveCover(request, { ...draft, campaignId: ID, version: 3 }, image)

    assert.deepEqual(result, { status: "saved", id: ID, version: 4, coverUrl: "https://cdn.example/c1.jpg" })
    assert.equal(calls.length, 1)
    assert.equal(calls[0].method, "PUT")
    assert.equal(calls[0].path, `/v1/gamification/marca/campaigns/${ID}/cover?version=3`)
    assert.equal(calls[0].body, image)

    const { init } = buildRequest({ baseUrl: "https://api.example", token: "t", marcaId: ID }, "PUT", calls[0].path, calls[0].body)
    assert.equal((init.headers as Record<string, string>)["Content-Type"], "image/jpeg")
    assert.equal(init.body, image)
  })

  it("saves the draft first when the campaign has no id yet", async () => {
    const { calls, request } = fakeRequest([view(1), { coverUrl: "https://cdn.example/c1.jpg", version: 2 }])

    const result = await saveCover(request, draft, image)

    assert.deepEqual(result, { status: "saved", id: ID, version: 2, coverUrl: "https://cdn.example/c1.jpg" })
    assert.equal(calls[0].method, "POST")
    assert.equal(calls[0].path, "/v1/gamification/marca/campaigns")
    assert.equal(calls[1].path, `/v1/gamification/marca/campaigns/${ID}/cover?version=1`)
  })

  it("keeps the draft and shows the error on cover_storage_unavailable", async () => {
    const { request } = fakeRequest([new ApiError(503, "cover_storage_unavailable")])
    const before = { ...draft, campaignId: ID, version: 3 }

    const result = await saveCover(request, before, image)

    assert.equal(result.status, "cover_failed")
    if (result.status !== "cover_failed") return
    assert.equal(result.version, 3)
    assert.match(result.message, /capa/)
    assert.doesNotMatch(result.message, /cover_storage_unavailable/)
    assert.equal(before.coverImage, undefined)
    assert.deepEqual(before, { ...draft, campaignId: ID, version: 3 })
  })

  it("does not upload when the first save is refused", async () => {
    const { calls, request } = fakeRequest([new ApiError(422, "campaign_invalid", undefined, { field: "name" })])

    const result = await saveCover(request, draft, image)

    assert.equal(result.status, "invalid")
    assert.equal(calls.length, 1)
  })

  it("reports a stale version as a conflict", async () => {
    const { request } = fakeRequest([new ApiError(409, "campaign_version_conflict")])

    const result = await saveCover(request, { ...draft, campaignId: ID, version: 3 }, image)

    assert.deepEqual(result, { status: "conflict" })
  })
})
