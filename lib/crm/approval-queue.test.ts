import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { decideApplication, type ReviewedApplication } from "../api/application-forms"
import { approveParticipation, type MarcaParticipation } from "../api/participations"
import type { BrandCreator } from "../api/brand-creators"
import { ApiError } from "../api/client"
import { QUEUE_KIND_LABEL, approvalCampaignIds, buildQueue, keepAfterCampaignError, queueActions, reasonLabel } from "./approval-queue"

const MARCA_APP = "7a1c2b3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d"
const ANA = "11111111-1111-4111-8111-111111111111"
const BIA = "22222222-2222-4222-8222-222222222222"
const VERAO = "c0000000-0000-4000-8000-000000000001"
const INVERNO = "c0000000-0000-4000-8000-000000000002"

function application(overrides: Partial<ReviewedApplication> = {}): ReviewedApplication {
  return {
    id: MARCA_APP,
    creatorId: ANA,
    status: "submitted",
    name: "Ana Teste",
    email: "ana@example.com",
    phone: "",
    handles: { instagram: "@ana.teste" },
    score: null,
    campaignIds: [VERAO],
    createdAt: "2026-12-10T12:00:00Z",
    ...overrides,
  }
}

function participation(overrides: Partial<MarcaParticipation> = {}): MarcaParticipation {
  return {
    id: "p-1",
    campaignId: VERAO,
    campaignName: "Campanha Verão",
    creatorId: ANA,
    status: "PENDING",
    reason: null,
    origin: "APPLICATION",
    applicationId: MARCA_APP,
    entryApproved: false,
    createdAt: "2026-12-10T12:00:01Z",
    updatedAt: "2026-12-10T12:00:01Z",
    ...overrides,
  }
}

const BIA_CREATOR: BrandCreator = { id: BIA, name: "Bia Teste", handles: { tiktok: "@bia.teste" }, linkStatus: "active" }

function fakeRequest(answer: unknown) {
  const calls: { method: string; path: string; body?: unknown }[] = []
  const request = async <T,>(method: string, path: string, body?: unknown) => {
    calls.push({ method, path, body })
    return answer as T
  }
  return { calls, request }
}

describe("Fila de aprovação do CRM (front#131)", () => {
  it("candidatura com Campanha vira uma linha só, com o nome da Campanha", () => {
    const rows = buildQueue([application()], [participation()], [])
    assert.equal(rows.length, 1)
    assert.equal(rows[0].kind, "entry_campaign")
    assert.equal(QUEUE_KIND_LABEL[rows[0].kind], "Entrada na Marca + Campanha")
    assert.equal(rows[0].name, "Ana Teste")
    assert.deepEqual(rows[0].campaigns.map((campaign) => campaign.name), ["Campanha Verão"])
  })

  it("pedido de quem já tem Vínculo leva a etiqueta Só Campanha", () => {
    const rows = buildQueue([], [participation({ id: "p-2", creatorId: BIA, origin: "LINK", applicationId: null, entryApproved: true })], [BIA_CREATOR])
    assert.equal(rows.length, 1)
    assert.equal(rows[0].kind, "campaign")
    assert.equal(QUEUE_KIND_LABEL[rows[0].kind], "Só Campanha")
    assert.equal(rows[0].name, "Bia Teste")
    assert.deepEqual(queueActions(rows[0]), ["approve_campaign", "reject_campaign"])
  })

  it("aprovar nos dois envia as Campanhas marcadas", async () => {
    const [row] = buildQueue(
      [application({ campaignIds: [VERAO, INVERNO] })],
      [participation(), participation({ id: "p-3", campaignId: INVERNO, campaignName: "Campanha Inverno" })],
      [],
    )
    const ids = approvalCampaignIds(row, new Set([INVERNO]), "both")
    const { calls, request } = fakeRequest({ id: MARCA_APP, status: "approved", onboardingId: "ob-1" })
    await decideApplication(request, row.applicationId!, "approve", ids)
    assert.deepEqual(calls, [{ method: "POST", path: `/v1/identity/marca/applications/${MARCA_APP}/approve`, body: { campaignIds: [INVERNO] } }])
  })

  it("aprovar só na Marca envia lista vazia", async () => {
    const [row] = buildQueue([application()], [participation()], [])
    const ids = approvalCampaignIds(row, new Set([VERAO]), "entry")
    const { calls, request } = fakeRequest({ id: MARCA_APP, status: "approved", onboardingId: "ob-1" })
    await decideApplication(request, row.applicationId!, "approve", ids)
    assert.deepEqual(calls[0].body, { campaignIds: [] })
  })

  it("pedido sem entrada aprovada não oferece aprovar só a Campanha", () => {
    const [joint] = buildQueue([application()], [participation()], [])
    assert.ok(!queueActions(joint).includes("approve_campaign"))
    // A request whose Application is not in the queue, with the entry still not approved.
    const [orphan] = buildQueue([], [participation({ applicationId: "a-outra" })], [])
    assert.equal(orphan.kind, "campaign")
    assert.ok(!queueActions(orphan).includes("approve_campaign"))
  })

  it("campaign_full mostra o motivo e mantém o pedido", async () => {
    const rows = buildQueue([], [participation({ id: "p-2", creatorId: BIA, origin: "LINK", applicationId: null, entryApproved: true })], [BIA_CREATOR])
    const paths: string[] = []
    const failing = async <T,>(_method: string, path: string): Promise<T> => {
      paths.push(path)
      throw new ApiError(409, "campaign_full", "sem vaga")
    }
    await assert.rejects(approveParticipation(failing, "p-2"), (err: unknown) => err instanceof ApiError && err.code === "campaign_full")
    assert.deepEqual(paths, ["/v1/gamification/marca/participations/p-2/approve"])
    const kept = keepAfterCampaignError(rows, rows[0].id, "campaign_full")
    assert.equal(kept.length, 1)
    assert.equal(kept[0].campaigns[0].reason, "CAMPAIGN_FULL")
    assert.equal(reasonLabel(kept[0].campaigns[0].reason), "Campanha lotada")
    // The reason the server stored shows too.
    const [stored] = buildQueue([], [participation({ entryApproved: true, applicationId: null, origin: "LINK", reason: "CAMPAIGN_FULL" })], [])
    assert.equal(reasonLabel(stored.campaigns[0].reason), "Campanha lotada")
  })

  it("borda: candidatura já decidida com pedido ainda pendente aparece como processando, sem ações", () => {
    const rows = buildQueue([application({ status: "approved" })], [participation()], [])
    assert.equal(rows.length, 1)
    assert.equal(rows[0].processing, true)
    assert.deepEqual(queueActions(rows[0]), [])
  })
})
