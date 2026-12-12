import { describe, it } from "node:test"
import assert from "node:assert/strict"
import type { HttpMethod } from "../api/client"
import {
  applicationAnswers,
  decideApplication,
  exportApplications,
  listApplications,
  type ApplicationAnswers,
} from "../api/application-forms"
import { answerRows, exportColumns, reviewDecision } from "./application-review"

const FORM = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b"
const APP = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a70"
const LABELS = { yes: "Sim", no: "Não", empty: "Sem resposta" }

type Call = { method: HttpMethod; path: string; body?: unknown }

function fakeRequest(answer: unknown) {
  const calls: Call[] = []
  const request = async <T,>(method: HttpMethod, path: string, body?: unknown): Promise<T> => {
    calls.push({ method, path, body })
    return answer as T
  }
  return { calls, request }
}

function detail(over: Partial<ApplicationAnswers> = {}): ApplicationAnswers {
  return {
    id: APP,
    creatorId: "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a71",
    status: "submitted",
    name: "Creator Teste",
    email: "creator@example.com",
    phone: "+5511900000000",
    handles: { instagram: "@creator.teste" },
    score: 75,
    campaignIds: [],
    createdAt: "2026-12-10T12:00:00Z",
    termsVersion: 2,
    // The version answered offered Moda and Beleza; the current one may not.
    questions: [
      { id: "q1", type: "single_choice", title: "Nicho", required: true, options: ["Moda", "Beleza"], match: { weight: 2 } },
      { id: "q2", type: "multiple_choice", title: "Formatos", required: false, options: ["Reels", "Stories", "Lives"], match: { weight: 1 } },
      { id: "q3", type: "yes_no", title: "Já trabalhou com a marca?", required: true, match: { weight: 0 } },
      { id: "q4", type: "short_text", title: "Cidade", required: false, match: { weight: 0 } },
    ],
    answers: { q1: "Beleza", q2: ["Reels", "Lives"], q3: "no" },
    ...over,
  }
}

describe("candidaturas do formulário", () => {
  it("lista vem de GET …/application-forms/<id>/applications com filtros", async () => {
    const { calls, request } = fakeRequest({ applications: [], nextCursor: "abc" })
    const page = await listApplications(request, FORM, { status: "submitted", stage: "p2", q: " ana " }, "c1")
    assert.deepEqual(calls, [
      { method: "GET", path: `/v1/identity/marca/application-forms/${FORM}/applications?status=submitted&stage=p2&q=ana&cursor=c1`, body: undefined },
    ])
    assert.equal(page.nextCursor, "abc")
  })

  it("sem filtro a lista vai sem query", async () => {
    const { calls, request } = fakeRequest({ applications: [] })
    await listApplications(request, FORM, { status: "", stage: "", q: "" })
    assert.equal(calls[0].path, `/v1/identity/marca/application-forms/${FORM}/applications`)
  })

  it("detalhe mostra as opções da versão respondida", async () => {
    const { calls, request } = fakeRequest(detail())
    const rows = answerRows(await applicationAnswers(request, APP), LABELS)
    assert.equal(calls[0].path, `/v1/identity/marca/applications/${APP}/answers`)
    assert.deepEqual(rows[0], {
      id: "q1",
      title: "Nicho",
      text: "Beleza",
      options: [
        { label: "Moda", chosen: false },
        { label: "Beleza", chosen: true },
      ],
    })
    assert.deepEqual(rows[1].options.filter((option) => option.chosen).map((option) => option.label), ["Reels", "Lives"])
    assert.equal(rows[2].text, "Não")
    assert.deepEqual(rows[3], { id: "q4", title: "Cidade", text: "Sem resposta", options: [] })
  })

  it("candidatura de antes do formulário não tem perguntas", () => {
    assert.deepEqual(answerRows(detail({ questions: [], answers: {} }), LABELS), [])
  })

  it("exportar baixa o CSV da API", async () => {
    const csv = "name,score\nCreator Teste,75\n"
    const { calls, request } = fakeRequest(csv)
    const text = await exportApplications(request, FORM, { status: "", stage: "p3", q: "" }, exportColumns(["email", "phone", "stage"], ["phone"]))
    assert.equal(text, csv)
    assert.equal(
      calls[0].path,
      `/v1/identity/marca/application-forms/${FORM}/applications.csv?stage=p3&columns=name%2Cscore%2Cstatus%2CcreatedAt%2Cemail%2Cstage`,
    )
  })

  it("aprovar chama POST /v1/identity/marca/applications/<id>/approve", async () => {
    const { calls, request } = fakeRequest({ id: APP, status: "approved", linkId: "l1" })
    await decideApplication(request, APP, "approve")
    assert.deepEqual(calls, [{ method: "POST", path: `/v1/identity/marca/applications/${APP}/approve`, body: undefined }])
  })

  it("recusar chama POST …/reject", async () => {
    const { calls, request } = fakeRequest({ id: APP, status: "rejected" })
    await decideApplication(request, APP, "reject")
    assert.equal(calls[0].path, `/v1/identity/marca/applications/${APP}/reject`)
  })

  it("o status da API vira a decisão da tela", () => {
    assert.equal(reviewDecision("submitted"), "pendente")
    assert.equal(reviewDecision("approved"), "aceito")
    assert.equal(reviewDecision("rejected"), "rejeitado")
  })
})
