import { describe, it } from "node:test"
import assert from "node:assert/strict"
import type { HttpMethod } from "../api/client"
import { fromApi, toApi } from "./api-mapping"
import { saveDraft } from "./save-draft"
import { WIZARD_STEPS, stepWithoutForm } from "./wizard-steps"

const ID = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b"
const FORM_ID = "0193a1b2-0000-7000-8000-000000000042"

const ids: string[] = WIZARD_STEPS.map((step) => step.id)

// The application form belongs to the Brand, not to the Campaign (architecture#65).
describe("application form out of the Campaign wizard", () => {
  it("o assistente não tem a etapa de formulário", () => {
    assert.equal(ids.includes("form"), false)
  })

  it("a etapa seguinte ao teto é a da comunidade", () => {
    assert.equal(ids[ids.indexOf("cap") + 1], "community")
  })

  it("toApi não envia applicationFormId", () => {
    // A draft kept in the browser may still carry the old choice.
    const body = toApi({ name: "Black Friday", formId: FORM_ID })
    assert.equal("applicationFormId" in body, false)
  })

  it("Campanha antiga com formulário escolhido abre e salva sem erro", async () => {
    const old = { id: ID, status: "DRAFT", updatedAt: "2026-12-03T12:00:00Z", version: 2, name: "Black Friday", applicationFormId: FORM_ID }
    const loaded = fromApi(old)
    assert.deepEqual(loaded.draft, { name: "Black Friday" })

    const calls: { method: HttpMethod; body?: unknown }[] = []
    const request = async <T,>(method: HttpMethod, _path: string, body?: unknown): Promise<T> => {
      calls.push({ method, body })
      return { ...old, version: 3 } as T
    }
    const saved = await saveDraft(request, { ...loaded.draft, campaignId: loaded.id, version: loaded.version })
    assert.deepEqual(saved, { status: "saved", id: ID, version: 3 })
    assert.equal(calls[0].method, "PUT")
    assert.equal("applicationFormId" in (calls[0].body as object), false)
  })

  it("rascunho salvo na etapa removida abre na comunidade; os demais ficam na mesma etapa", () => {
    // The saved step is an index: 9 was the form step, between cap and community.
    // (and before the Pódio step existed, which is a later shift: see podium-step.test.ts).
    const idsBeforePodium = ids.filter((id) => id !== "podium")
    const before = [...idsBeforePodium.slice(0, 9), "form", ...idsBeforePodium.slice(9)]
    assert.equal(idsBeforePodium[stepWithoutForm(9)], "community")
    before.forEach((id, index) => {
      if (id !== "form") assert.equal(idsBeforePodium[stepWithoutForm(index)], id)
    })
  })
})
