import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { ApiError, type HttpMethod } from "../api/client"
import type { CampaignView } from "../api/campaigns"
import type { CampaignStatus } from "../mock-data/campaigns"
import type { WizardDraft } from "../stores/campaigns"
import { availableActions, blockedChange, campaignErrorText, canPublish, isReadOnly, lockedSteps } from "./edit-rules"
import { changeState, publishDraft } from "./publish"

const ID = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b"
const TODAY = "2026-12-03"
const ALL: CampaignStatus[] = ["rascunho", "aberta", "em_execucao", "concluida", "cancelada", "arquivada"]

function view(version: number, status: string): CampaignView {
  return { id: ID, status, updatedAt: "2026-12-03T12:00:00Z", version, name: "Black Friday" }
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

describe("campaign status rules in the UI", () => {
  it("locks start date, commercial terms and visibility when RUNNING", () => {
    for (const patch of [
      { startDate: "2026-12-04" },
      { visibility: "privada" as const },
      { commercialTerms: ["fixo" as const] },
      { fixedFeePerPost: 100 },
      { commissionModes: ["fixed" as const] },
      { commissionPercent: 15 },
      { commissionFixed: 30 },
    ]) {
      assert.equal(blockedChange("em_execucao", patch, TODAY), Object.keys(patch)[0])
      assert.equal(blockedChange("aberta", patch, TODAY), null)
    }
    assert.equal(blockedChange("em_execucao", { endDate: "2026-12-02" }, TODAY), "endDate")
    assert.equal(blockedChange("em_execucao", { endDate: TODAY }, TODAY), null)
    assert.equal(blockedChange("em_execucao", { description: "nova" }, TODAY), null)
    assert.deepEqual(lockedSteps("em_execucao"), ["privacy", "terms", "scoring", "podium"])
    assert.deepEqual(lockedSteps("aberta"), [])
  })

  it("opens FINISHED, CANCELLED and ARCHIVED as read-only", () => {
    assert.deepEqual(ALL.filter(isReadOnly), ["concluida", "cancelada", "arquivada"])
    assert.equal(isReadOnly(undefined), false)
    assert.equal(blockedChange("concluida", { description: "x" }, TODAY), "readOnly")
  })

  it("offers cancel only for OPEN and RUNNING, archive only for DRAFT, FINISHED and CANCELLED", () => {
    assert.deepEqual(ALL.filter((status) => availableActions(status).cancel), ["aberta", "em_execucao"])
    assert.deepEqual(ALL.filter((status) => availableActions(status).archive), ["rascunho", "concluida", "cancelada"])
    assert.deepEqual(availableActions(undefined), { cancel: false, archive: false })
  })
})

describe("publish", () => {
  const draft: WizardDraft = { name: "Black Friday", strategy: "vendas", visibility: "publica", commercialTerms: ["comissao"], commissionModes: ["percent"], commissionPercent: 10 }

  it("blocks publish until terms are accepted", () => {
    assert.equal(canPublish({ ...draft, termsAccepted: false }), false)
    assert.equal(canPublish({ ...draft, termsAccepted: true }), true)
    assert.equal(canPublish({ ...draft, termsAccepted: true, status: "aberta" }), false)
  })

  it("calls POST /{id}/publish with version and shows the returned status", async () => {
    const { calls, request } = fakeRequest([view(4, "DRAFT"), view(5, "OPEN")])

    const result = await publishDraft(request, { ...draft, campaignId: ID, version: 3, termsAccepted: true })

    assert.deepEqual(result, { status: "published", id: ID, version: 5, campaignStatus: "aberta" })
    assert.equal(calls[0].method, "PUT")
    assert.equal(calls[1].method, "POST")
    assert.equal(calls[1].path, `/v1/gamification/marca/campaigns/${ID}/publish`)
    assert.deepEqual(calls[1].body, { version: 4, termsAccepted: true })
  })

  it("creates the draft first when it was never saved", async () => {
    const { calls, request } = fakeRequest([view(1, "DRAFT"), view(2, "RUNNING")])

    const result = await publishDraft(request, { ...draft, termsAccepted: true })

    assert.deepEqual(result, { status: "published", id: ID, version: 2, campaignStatus: "em_execucao" })
    assert.deepEqual(calls.map((call) => call.method), ["POST", "POST"])
  })

  it("stops before publishing when the save is rejected", async () => {
    const { calls, request } = fakeRequest([new ApiError(409, "campaign_version_conflict")])

    const result = await publishDraft(request, { ...draft, campaignId: ID, version: 1, termsAccepted: true })

    assert.deepEqual(result, { status: "conflict" })
    assert.equal(calls.length, 1)
  })

  it("keeps the saved version when the server refuses to publish", async () => {
    const refused = new ApiError(422, "campaign_terms_required")
    const { request } = fakeRequest([view(4, "DRAFT"), refused])

    const result = await publishDraft(request, { ...draft, campaignId: ID, version: 3, termsAccepted: true })

    assert.deepEqual(result, { status: "publish_failed", id: ID, version: 4, error: refused })
  })

  it("cancels and archives with the version and reads the new status", async () => {
    const { calls, request } = fakeRequest([view(6, "CANCELLED"), view(7, "ARCHIVED")])

    assert.deepEqual(await changeState(request, ID, 5, "cancel"), { version: 6, campaignStatus: "cancelada" })
    assert.deepEqual(await changeState(request, ID, 6, "archive"), { version: 7, campaignStatus: "arquivada" })
    assert.equal(calls[0].path, `/v1/gamification/marca/campaigns/${ID}/cancel`)
    assert.deepEqual(calls[0].body, { version: 5 })
    assert.equal(calls[1].path, `/v1/gamification/marca/campaigns/${ID}/archive`)
  })

  it("translates campaign_field_locked and campaign_read_only from the server", () => {
    const locked = new ApiError(409, "campaign_field_locked", "Campo travado", { code: "campaign_field_locked", field: "startDate" })
    assert.equal(campaignErrorText(locked), "A data de início não muda com a Campanha em execução.")
    assert.equal(
      campaignErrorText(new ApiError(409, "campaign_read_only")),
      "Esta Campanha está concluída, cancelada ou arquivada e não aceita mudanças."
    )
    assert.equal(campaignErrorText(new ApiError(409, "campaign_invalid_transition")), "O status atual não permite esta ação. Recarregue a página.")
    assert.equal(campaignErrorText(new ApiError(0, "network_error")), null)
  })

  it("Campanha em_execucao trava a etapa e blockedChange devolve scoringRules", () => {
    const patch = { scoringRules: [{ factTypeKey: "post_stories", mode: "unidade" as const, points: 3 }] }

    assert.equal(blockedChange("em_execucao", patch, TODAY), "scoringRules")
    assert.equal(blockedChange("aberta", patch, TODAY), null)
    assert.ok(lockedSteps("em_execucao").includes("scoring"))
    assert.equal(lockedSteps("rascunho").includes("scoring"), false)
  })

  it("409 campaign_field_locked com field scoringRules vira texto pt-BR", () => {
    const locked = new ApiError(409, "campaign_field_locked", "Campo travado", { code: "campaign_field_locked", field: "scoringRules" })

    assert.equal(campaignErrorText(locked), "A pontuação não muda com a Campanha em execução.")
  })
})
