import { describe, it } from "node:test"
import assert from "node:assert/strict"
import type { ApplicationForm, FormStatus } from "../mock-data/forms"
import { fromApi, toApi } from "./api-mapping"
import { DEFAULT_FORM_LABEL, campaignFormOptions, formChoiceLabel } from "./application-form"

const FORM_ID = "0193a1b2-0000-7000-8000-000000000042"

function form(id: string, organizationId: string, status: FormStatus, title = `Formulário ${id}`): ApplicationForm {
  return {
    id,
    organizationId,
    organizationName: "Marca Teste",
    scope: "brand",
    title,
    description: "",
    status,
    questions: [],
    createdAt: "2026-12-01",
    updatedAt: "2026-12-01",
  }
}

describe("application form in the Campaign wizard", () => {
  it("toApi envia applicationFormId", () => {
    const body = toApi({ name: "Black Friday", formId: FORM_ID })
    assert.equal(body.applicationFormId, FORM_ID)
  })

  it("sem escolha envia nulo e mostra 'Padrão da Marca'", () => {
    const body = toApi({ name: "Black Friday" })
    assert.equal(body.applicationFormId, null)
    assert.equal("applicationFormId" in body, true)
    assert.equal(formChoiceLabel(undefined, []), "Padrão da Marca")
    assert.equal(DEFAULT_FORM_LABEL, "Padrão da Marca")
  })

  it("lista só formulários publicados da Marca", () => {
    const forms = [
      form("f-pub", "org-a", "publicado", "Candidatura de verão"),
      form("f-draft", "org-a", "rascunho"),
      form("f-off", "org-a", "inativo"),
      form("f-arch", "org-a", "arquivado"),
      form("f-other", "org-b", "publicado"),
    ]
    const options = campaignFormOptions(forms, "org-a")
    assert.deepEqual(options.map((item) => item.id), ["f-pub"])
    assert.equal(formChoiceLabel("f-pub", options), "Candidatura de verão")
  })

  it("lê o applicationFormId salvo de volta no rascunho", () => {
    const base = { id: "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b", status: "DRAFT", updatedAt: "2026-12-03T12:00:00Z", version: 2, name: "x" }
    assert.equal(fromApi({ ...base, applicationFormId: FORM_ID }).draft.formId, FORM_ID)
    assert.equal("formId" in fromApi({ ...base, applicationFormId: null }).draft, false)
  })

  it("um formulário salvo que não está na lista não vira 'Padrão da Marca'", () => {
    assert.equal(formChoiceLabel(FORM_ID, []), "Formulário escolhido")
  })
})
