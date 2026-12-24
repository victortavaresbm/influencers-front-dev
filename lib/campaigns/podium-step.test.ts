import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { ApiError, type HttpMethod } from "../api/client"
import type { CampaignView } from "../api/campaigns"
import { fromApi, toApi } from "./api-mapping"
import { blockedChange, campaignErrorText, lockedFieldText, lockedSteps } from "./edit-rules"
import { reusableContent, reuseInto } from "./reuse"
import { addPrize, podiumSkipBlock, prizeText, podiumNeedsEndDate, podiumValid, prizeValid, removePrize, resizePodium, setPrize, type PodiumPosition } from "./podium-step"
import { publishDraft } from "./publish"
import { saveDraft } from "./save-draft"
import { WIZARD_STEPS, stepWithPodium, stepWithoutForm } from "./wizard-steps"
import type { WizardDraft } from "../stores/campaigns"

const ID = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b"
const TODAY = "2026-12-03"

const podium: PodiumPosition[] = [
  { position: 1, prizes: [{ kind: "dinheiro", amount: 1500.5 }, { kind: "fisico", description: "Kit de produtos" }] },
  { position: 2, prizes: [{ kind: "digital", description: "1 ano de assinatura" }] },
  { position: 3, prizes: [{ kind: "dinheiro", amount: 200 }] },
]

const base: WizardDraft = { name: "Black Friday", strategy: "vendas", visibility: "publica", endDate: "2026-12-31", podium }

function view(extra: Partial<CampaignView> = {}): CampaignView {
  return { id: ID, status: "DRAFT", updatedAt: "2026-12-03T12:00:00Z", version: 1, name: "Black Friday", ...extra }
}

function fakeRequest(answers: Array<unknown | ApiError>) {
  const calls: { method: HttpMethod; path: string; body?: unknown }[] = []
  const request = async <T,>(method: HttpMethod, path: string, body?: unknown): Promise<T> => {
    calls.push({ method, path, body })
    const answer = answers.shift()
    if (answer instanceof ApiError) throw answer
    return answer as T
  }
  return { calls, request }
}

describe("Pódio step", () => {
  it("mapeia 3 posições com dinheiro e prêmio físico para podium, ida e volta", () => {
    const body = toApi(base)
    assert.deepEqual(body.podium, [
      { position: 1, prizes: [{ kind: "CASH", amountCents: 150050 }, { kind: "PHYSICAL", description: "Kit de produtos" }] },
      { position: 2, prizes: [{ kind: "DIGITAL", description: "1 ano de assinatura" }] },
      { position: 3, prizes: [{ kind: "CASH", amountCents: 20000 }] },
    ])
    const back = fromApi(view({ podium: body.podium })).draft
    assert.deepEqual(back.podium, podium)
  })

  it("Campanha antiga, sem podium, abre com a etapa vazia", () => {
    for (const old of [view(), view({ podium: [] })]) {
      const { draft } = fromApi(old)
      assert.equal(draft.podium, undefined)
    }
    assert.ok(WIZARD_STEPS.find((step) => step.id === "podium")?.optional)
    assert.equal(podiumValid(undefined), true)
  })

  it("salvar outra etapa mantém o Pódio", async () => {
    // The PUT carries the whole Campaign: it must carry the Pódio the load brought.
    const loaded = fromApi(view({ version: 4, podium: toApi(base).podium }))
    const { calls, request } = fakeRequest([view({ version: 5 })])
    const edited = { ...loaded.draft, name: "Outro nome", campaignId: loaded.id, version: loaded.version }
    await saveDraft(request, edited)
    assert.equal(calls[0].method, "PUT")
    assert.deepEqual((calls[0].body as { podium: unknown }).podium, toApi(base).podium)
    // Without a Pódio the list goes empty, which is how the server removes it.
    assert.deepEqual(toApi({ name: "x" }).podium, [])
  })

  it("dinheiro exige valor; físico e digital exigem descrição", () => {
    assert.equal(prizeValid({ kind: "dinheiro" }), false)
    assert.equal(prizeValid({ kind: "dinheiro", amount: 0 }), false)
    assert.equal(prizeValid({ kind: "dinheiro", amount: 0.004 }), false)
    assert.equal(prizeValid({ kind: "dinheiro", amount: 10 }), true)
    for (const kind of ["fisico", "digital"] as const) {
      assert.equal(prizeValid({ kind }), false)
      assert.equal(prizeValid({ kind, description: "   " }), false)
      assert.equal(prizeValid({ kind, description: "x".repeat(201) }), false)
      assert.equal(prizeValid({ kind, description: "Camiseta" }), true)
    }
    assert.equal(podiumValid(podium), true)
    assert.equal(podiumValid([{ position: 1, prizes: [{ kind: "dinheiro" }] }]), false)
    assert.equal(podiumValid([{ position: 1, prizes: [] }]), false)
  })

  it("resizes positions and prizes within the limits", () => {
    const three = resizePodium(podium, 3)
    assert.deepEqual(resizePodium(three, 2).map((item) => item.position), [1, 2])
    const more = resizePodium(three, 4)
    assert.deepEqual(more[3], { position: 4, prizes: [{ kind: "dinheiro" }] })
    assert.equal(resizePodium(undefined, 99).length, 10)
    assert.equal(resizePodium(three, 0).length, 0)
    let full = resizePodium(undefined, 1)
    for (let i = 0; i < 8; i += 1) full = addPrize(full, 1)
    assert.equal(full[0].prizes.length, 5)
    assert.equal(removePrize(resizePodium(undefined, 1), 1, 0)[0].prizes.length, 1)
    assert.equal(removePrize(podium, 1, 0)[0].prizes.length, 1)
    assert.deepEqual(setPrize(podium, 3, 0, { kind: "digital", description: "x" })[2].prizes, [{ kind: "digital", description: "x" }])
  })

  it("Pódio sem data de fim bloqueia publicar e leva à etapa da data", async () => {
    for (const noEnd of [{ endDate: undefined }, { endDateNotApplicable: true }]) {
      const { calls, request } = fakeRequest([])
      const result = await publishDraft(request, { ...base, ...noEnd, termsAccepted: true })
      assert.deepEqual(result, { status: "invalid", code: "campaign_invalid", stepId: "identity", field: "endDate" })
      assert.equal(calls.length, 0)
    }
    assert.equal(podiumNeedsEndDate(base), false)
    assert.equal(podiumNeedsEndDate({ endDate: undefined, podium: [] }), false)
    // Saving a draft without the date is allowed: the server only asks it to publish.
    const { calls, request } = fakeRequest([view()])
    assert.equal((await saveDraft(request, { ...base, endDate: undefined })).status, "saved")
    assert.equal(calls.length, 1)
  })

  it("leads a server refusal of the Pódio or its date to the right step", async () => {
    for (const [field, stepId] of [["podium", "podium"], ["endDate", "identity"]] as const) {
      const { request } = fakeRequest([new ApiError(422, "campaign_invalid", "x", { field })])
      assert.deepEqual(await saveDraft(request, base), { status: "invalid", code: "campaign_invalid", stepId, field })
    }
  })

  it("Campanha publicada com Pódio não deixa tirar a data de fim", () => {
    for (const status of ["aberta", "em_execucao"] as const) {
      assert.equal(blockedChange(status, { endDate: undefined }, TODAY, base), "endDateWithPodium")
      assert.equal(blockedChange(status, { endDateNotApplicable: true, endDate: undefined }, TODAY, base), "endDateWithPodium")
      assert.equal(blockedChange(status, { endDate: "2027-01-15" }, TODAY, base), null)
      // No Pódio, nothing holds the date.
      assert.equal(blockedChange(status, { endDate: undefined }, TODAY, { ...base, podium: [] }), null)
    }
    // A Campaign with a Pódio but no date yet may get one (and uncheck "sem data").
    const undated = { ...base, endDate: undefined, endDateNotApplicable: true }
    for (const status of ["aberta", "em_execucao"] as const) {
      assert.equal(blockedChange(status, { endDateNotApplicable: false }, TODAY, undated), null)
      assert.equal(blockedChange(status, { endDate: "2027-01-15", endDateNotApplicable: false }, TODAY, undated), null)
    }
    // A draft is free to take it off.
    assert.equal(blockedChange("rascunho", { endDate: undefined }, TODAY, base), null)
    assert.match(lockedFieldText("endDateWithPodium"), /Pódio/)
  })

  it("em execução trava a etapa e blockedChange devolve podium", () => {
    assert.equal(blockedChange("em_execucao", { podium: [] }, TODAY, base), "podium")
    assert.equal(blockedChange("em_execucao", { podium }, TODAY, base), "podium")
    assert.equal(blockedChange("aberta", { podium: [] }, TODAY, base), null)
    assert.equal(blockedChange("rascunho", { podium: [] }, TODAY, base), null)
    assert.ok(lockedSteps("em_execucao").includes("podium"))
    assert.ok(!lockedSteps("aberta").includes("podium"))
    assert.equal(lockedFieldText("podium"), "O Pódio não muda com a Campanha em execução.")
    const locked = new ApiError(409, "campaign_field_locked", "x", { field: "podium" })
    assert.equal(campaignErrorText(locked), "O Pódio não muda com a Campanha em execução.")
  })

  it("reuse and saved templates bring the Pódio, without the date", () => {
    const next = reuseInto({ reservedId: "camp_1" }, base)
    assert.deepEqual(next.podium, podium)
    assert.equal(next.endDate, undefined)
    assert.deepEqual(reusableContent(base).podium, podium)
    // ... so the copy cannot be published until the Member sets a date.
    assert.equal(podiumNeedsEndDate(next), true)
  })

  it("skipping with a half-edited saved Pódio is refused, never drops it", () => {
    // Saved and complete, then one prize half-edited: the draft still holds all of it.
    const edited = setPrize(podium, 1, 0, { kind: "dinheiro" })
    assert.match(podiumSkipBlock(edited) ?? "", /incompleto/)
    assert.equal(edited.length, 3)
    assert.equal(podiumSkipBlock(podium), null)
    assert.equal(podiumSkipBlock(undefined), null)
    assert.equal(podiumSkipBlock([]), null)
  })

  it("writes each Prêmio for the review", () => {
    assert.match(prizeText({ kind: "dinheiro", amount: 1500.5 }), /1\.500,50/)
    assert.equal(prizeText({ kind: "fisico", description: "Kit" }), "Prêmio físico: Kit")
    assert.equal(prizeText({ kind: "digital", description: "Curso" }), "Benefício digital: Curso")
  })

  it("keeps who stopped on a later step on the same step", () => {
    const ids: string[] = WIZARD_STEPS.map((step) => step.id)
    const index = ids.indexOf("podium")
    assert.equal(ids[index - 1], "scoring")
    assert.equal(WIZARD_STEPS[index].group, "condicoes")
    // The old order, without the Pódio step.
    const old = ids.filter((id) => id !== "podium")
    old.forEach((id, at) => assert.equal(ids[stepWithPodium(at)], id))
    // From a build before the form removal, both shifts apply in order.
    assert.equal(ids[stepWithPodium(stepWithoutForm(14))], "brief")
  })
})
