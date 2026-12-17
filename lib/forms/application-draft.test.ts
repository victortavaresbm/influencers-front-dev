import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { ApiError, type HttpMethod } from "../api/client"
import type { ApplicationDraft } from "../api/application-drafts"
import { draftOrigin, draftScreen, openDraft, savePage, sendDraft, type DraftCalls } from "./application-draft"

const FORM = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b"
const DRAFT = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a60"
const CAMPAIGN = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a61"
const RETURN = `/lp/${FORM}?utm_source=ig`

const field = (id: string, questionId: string) => ({ id, type: "field", questionId })
const button = (id: string, pageId: string) => ({ id, type: "button", action: { kind: "page", pageId } })

function draft(over: Partial<ApplicationDraft> = {}): ApplicationDraft {
  return {
    id: DRAFT,
    formId: FORM,
    formVersion: 2,
    campaignId: null,
    origin: "public_link",
    currentPageId: "p1",
    visitedPageIds: [],
    answers: {},
    content: {
      pages: [
        { id: "p1", name: "Sobre você", kind: "form", final: false, blocks: [field("b1", "q1"), button("go1", "p2")] },
        { id: "p2", name: "Conteúdo", kind: "form", final: false, blocks: [field("b2", "q2"), button("go2", "p3")] },
        { id: "p3", name: "Vídeo", kind: "form", final: false, blocks: [field("b3", "q3"), button("go3", "fim")] },
        { id: "fim", name: "Obrigado", kind: "thanks", final: true, blocks: [] },
      ],
      questions: [
        { id: "q1", type: "single_choice", title: "Nicho", required: true, options: ["Moda", "Beleza"] },
        { id: "q2", type: "multiple_choice", title: "Formatos", required: false, options: ["Reels", "Stories"] },
        { id: "q3", type: "video_response", title: "Vídeo", required: true },
      ],
      theme: {},
      flow: { entryPageId: "p1" },
    },
    ...over,
  }
}

type Call = { method: HttpMethod; path: string; body?: unknown }

function fakeCalls(answers: Array<unknown | ApiError>, accept = true) {
  const calls: Call[] = []
  let asked = 0
  const request = async <T,>(method: HttpMethod, path: string, body?: unknown): Promise<T> => {
    calls.push({ method, path, body })
    const answer = answers.shift()
    if (answer instanceof ApiError) throw answer
    return answer as T
  }
  const ctx: DraftCalls = {
    request,
    askTerms: async () => {
      asked++
      return accept
    },
    returnTo: RETURN,
  }
  return { calls, ctx, asked: () => asked }
}

describe("application draft", () => {
  it("salvar página chama PUT …/pages/<id> e navega para nextPageId", async () => {
    const { calls, ctx } = fakeCalls([draft({ currentPageId: "p3", nextPageId: "p3", visitedPageIds: ["p1"] })])
    const page = draft().content.pages[0]

    const result = await savePage(ctx, DRAFT, page, [{ questionId: "q1", value: "Moda" }, { questionId: "q9", value: "fora" }], "go1")

    assert.deepEqual(result, { status: "page", pageId: "p3" })
    assert.equal(calls[0].method, "PUT")
    assert.equal(calls[0].path, `/v1/identity/me/application-drafts/${DRAFT}/pages/p1`)
    assert.deepEqual(calls[0].body, { answers: { q1: "Moda" }, actionBlockId: "go1" })
  })

  it("resposta recusada marca a pergunta do field", async () => {
    const { ctx } = fakeCalls([new ApiError(422, "application_answer_invalid_video_link", undefined, { field: "q3" })])

    const result = await savePage(ctx, DRAFT, draft().content.pages[2], [{ questionId: "q3", value: "https://vimeo.com/1" }], "go3")

    assert.deepEqual(result, { status: "invalid", questionIds: ["q3"] })
  })

  it("ao voltar abre a currentPageId do rascunho", async () => {
    const saved = draft({ currentPageId: "p3", visitedPageIds: ["p1", "p2"], answers: { q1: "Moda", q2: ["Reels"] } })
    const { calls, ctx } = fakeCalls([saved])

    const result = await openDraft(ctx, FORM, CAMPAIGN)

    assert.equal(result.status, "draft")
    assert.deepEqual(calls[0], {
      method: "POST",
      path: `/v1/identity/me/application-forms/${FORM}/drafts`,
      body: { campaignId: CAMPAIGN, origin: "public_link" },
    })
    const screen = draftScreen(saved)
    assert.equal(screen.pageId, "p3")
    assert.deepEqual(screen.history, ["p1", "p2"])
    assert.deepEqual(screen.answers, [
      { questionId: "q1", value: "Moda" },
      { questionId: "q2", value: ["Reels"] },
    ])
    assert.equal(screen.confirm, false)
  })

  it("rascunho parado na página final pede os termos sobre a última página respondida", () => {
    const screen = draftScreen(draft({ currentPageId: "fim", visitedPageIds: ["p1", "p2", "p3"] }))

    assert.equal(screen.pageId, "p3")
    assert.deepEqual(screen.history, ["p1", "p2"])
    assert.equal(screen.confirm, true)
  })

  it("envio manda termsVersion e mostra a página final", async () => {
    const { calls, ctx } = fakeCalls([{ id: "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a62", status: "submitted" }])

    const result = await sendDraft(ctx, DRAFT, 3, "fim")

    assert.deepEqual(result, { status: "sent", pageId: "fim" })
    assert.equal(calls[0].method, "POST")
    assert.equal(calls[0].path, `/v1/identity/me/application-drafts/${DRAFT}/submit`)
    assert.deepEqual(calls[0].body, { termsVersion: 3 })
  })

  it("termos de candidatura desatualizados pedem a versão nova", async () => {
    const { ctx } = fakeCalls([new ApiError(409, "application_terms_outdated")])

    assert.deepEqual(await sendDraft(ctx, DRAFT, 3, "fim"), { status: "terms_outdated" })
  })

  it("already_in_review sem Campanha mostra a candidatura em análise", async () => {
    const { ctx } = fakeCalls([{ status: "already_in_review" }])

    assert.deepEqual(await openDraft(ctx, FORM), { status: "in_review" })
  })

  it("em análise ou onboarding, mostra pedido enviado, sem formulário", async () => {
    const { calls, ctx } = fakeCalls([{ status: "already_in_review" }, { status: "already_in_onboarding" }])

    assert.deepEqual(await openDraft(ctx, FORM, CAMPAIGN, "opportunities"), { status: "requested" })
    assert.deepEqual(await openDraft(ctx, FORM, CAMPAIGN, "opportunities"), { status: "requested" })
    assert.deepEqual(calls[0].body, { campaignId: CAMPAIGN, origin: "opportunities" })
  })

  it("?origin=opportunities chega à identity como Oportunidades", () => {
    assert.equal(draftOrigin("?origin=opportunities"), "opportunities")
    assert.equal(draftOrigin("?origin=outra"), "public_link")
  })

  it("409 campaign_unavailable fecha a candidatura pela Campanha", async () => {
    const { ctx } = fakeCalls([new ApiError(409, "campaign_unavailable")])

    assert.deepEqual(await openDraft(ctx, FORM, CAMPAIGN), { status: "closed", message: "forms.campaignUnavailable" })
  })

  it("409 linked_creator não mostra formulário", async () => {
    const { ctx } = fakeCalls([new ApiError(409, "linked_creator")])

    assert.deepEqual(await openDraft(ctx, FORM), { status: "blocked" })
  })

  it("campaign_not_ready pede para tentar de novo", async () => {
    const { ctx } = fakeCalls([new ApiError(409, "campaign_not_ready"), new ApiError(409, "campaign_pending")])

    assert.deepEqual(await sendDraft(ctx, DRAFT, 3, "fim"), { status: "retry" })
    assert.deepEqual(await openDraft(ctx, FORM, CAMPAIGN), { status: "retry" })
  })

  it("aviso de compartilhamento do perfil aparece antes da primeira pergunta", () => {
    const entry = draftScreen(draft())

    assert.equal(entry.pageId, "p1")
    assert.equal(entry.shareNotice, true)
    assert.equal(draftScreen(draft({ currentPageId: "fim", visitedPageIds: ["p1", "p2", "p3"] })).shareNotice, true)
  })

  it("403 creator_registration_incomplete leva ao cadastro com return", async () => {
    const { ctx } = fakeCalls([new ApiError(403, "creator_registration_incomplete")])

    const result = await openDraft(ctx, FORM)

    assert.equal(result.status, "register")
    const href = new URL(result.status === "register" ? result.href : "", "https://app.example")
    assert.equal(href.pathname, "/creator/register")
    assert.equal(href.searchParams.get("return"), RETURN)
  })

  it("terms_version_outdated pede o aceite e volta", async () => {
    const { calls, ctx, asked } = fakeCalls([new ApiError(409, "terms_version_outdated"), draft()])

    const result = await openDraft(ctx, FORM)

    assert.equal(asked(), 1)
    assert.equal(calls.length, 2)
    assert.equal(result.status, "draft")
  })

  it("termos da Plataforma recusados não repetem a chamada", async () => {
    const { calls, ctx } = fakeCalls([new ApiError(409, "terms_version_outdated")], false)

    const result = await openDraft(ctx, FORM)

    assert.equal(calls.length, 1)
    assert.equal(result.status, "failed")
  })

  it("Marca lead responde 404 e a página diz formulário não encontrado", async () => {
    const { ctx } = fakeCalls([new ApiError(404, "application_form_not_found")])

    assert.deepEqual(await openDraft(ctx, FORM), { status: "not_found" })
  })
})
