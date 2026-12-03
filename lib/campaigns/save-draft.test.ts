import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { ApiError, type HttpMethod } from "../api/client"
import type { CampaignView } from "../api/campaigns"
import type { WizardDraft } from "../stores/campaigns"
import { saveDraft } from "./save-draft"

const ID = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b"
const draft: WizardDraft = { name: "Black Friday", strategy: "vendas", visibility: "publica", commercialTerms: ["comissao"], commissionModes: ["percent"], commissionPercent: 10 }

function view(version: number): CampaignView {
  return { id: ID, status: "DRAFT", updatedAt: "2026-12-03T12:00:00Z", version, name: "Black Friday" }
}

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

describe("saveDraft", () => {
  it("creates on first save and updates with the returned version afterwards", async () => {
    const { calls, request } = fakeRequest([view(1), view(2)])

    const first = await saveDraft(request, draft)
    assert.deepEqual(first, { status: "saved", id: ID, version: 1 })
    assert.equal(calls[0].method, "POST")
    assert.equal(calls[0].path, "/v1/gamification/marca/campaigns")

    const second = await saveDraft(request, { ...draft, campaignId: ID, version: 1 })
    assert.deepEqual(second, { status: "saved", id: ID, version: 2 })
    assert.equal(calls[1].method, "PUT")
    assert.equal(calls[1].path, `/v1/gamification/marca/campaigns/${ID}`)
    assert.equal((calls[1].body as { version: number }).version, 1)
  })

  it("turns campaign_version_conflict into a reload prompt and keeps local edits", async () => {
    const { request } = fakeRequest([new ApiError(409, "campaign_version_conflict")])
    const local: WizardDraft = { ...draft, campaignId: ID, version: 3, description: "editado aqui" }
    const before = structuredClone(local)

    const result = await saveDraft(request, local)

    assert.deepEqual(result, { status: "conflict" })
    assert.deepEqual(local, before)
  })

  it("shows campaign_invalid_period from the server on the dates step", async () => {
    const { request } = fakeRequest([new ApiError(422, "campaign_invalid_period", "Período inválido")])

    const result = await saveDraft(request, { ...draft, startDate: "2026-12-31", endDate: "2026-12-01" })

    assert.deepEqual(result, { status: "invalid", code: "campaign_invalid_period", stepId: "identity" })
  })

  it("sends a campaign_invalid field to the step that asks it", async () => {
    const problem = { code: "campaign_invalid", field: "commercialTerms" }
    const { request } = fakeRequest([new ApiError(422, "campaign_invalid", "Campanha inválida", problem)])

    const result = await saveDraft(request, { ...draft, commercialTerms: [] })

    assert.deepEqual(result, { status: "invalid", code: "campaign_invalid", stepId: "terms", field: "commercialTerms" })
  })

  it("lets other errors reach the caller", async () => {
    const { request } = fakeRequest([new ApiError(0, "network_error")])
    await assert.rejects(saveDraft(request, draft), (err: unknown) => err instanceof ApiError && err.code === "network_error")
  })
})
