import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { ApiError } from "../api/client"
import { loadPublicForm, type PublicApplicationForm } from "../api/public-application-forms"
import { publicFormToForm, publicPageLock } from "./public-page"

const FORM = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b"
const CAMPAIGN = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5c"
const BASE = "https://api.example.com"

const page: PublicApplicationForm = {
  formId: FORM,
  version: 3,
  notice: null,
  content: {
    pages: [{ id: "p1", name: "Início", kind: "landing", final: false, blocks: [{ id: "b1", type: "field", questionId: "q1" }] }],
    questions: [{ id: "q1", type: "text", title: "Seu nicho?", required: true }],
    theme: { primary: "#112233", logo: "https://cdn.example.com/logo.png" },
    flow: { entryPageId: "p1" },
  },
  terms: null,
}

function respond(status: number, body: unknown) {
  const calls: { url: string; init: RequestInit }[] = []
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    return new Response(JSON.stringify(body), { status })
  }) as unknown as typeof fetch
  return { calls, impl }
}

describe("public application form page", () => {
  it("/lp/<id> busca GET /v1/identity/public/application-forms/<id> sem token", async () => {
    const { calls, impl } = respond(200, page)

    const result = await loadPublicForm(BASE, { formId: FORM }, "?utm_source=ig&utm_medium=story&fbclid=x", impl)

    assert.deepEqual(result, page)
    assert.equal(calls.length, 1)
    assert.equal(calls[0].init.method, "GET")
    assert.equal(calls[0].url, `${BASE}/v1/identity/public/application-forms/${FORM}?utm_source=ig&utm_medium=story`)
    const headers = calls[0].init.headers as Record<string, string>
    assert.equal(headers.Authorization, undefined)
    assert.equal(headers["X-Marca-Id"], undefined)
  })

  it("chega pela Campanha em GET /v1/identity/public/campaigns/<id>/application-form", async () => {
    const { calls, impl } = respond(200, { notice: "campaign_pending", terms: null })

    const result = await loadPublicForm(BASE, { campaignId: CAMPAIGN }, "", impl)

    assert.equal(result.notice, "campaign_pending")
    assert.equal(calls[0].url, `${BASE}/v1/identity/public/campaigns/${CAMPAIGN}/application-form`)
  })

  it("404 vira ApiError application_form_not_found", async () => {
    const { impl } = respond(404, { code: "application_form_not_found", title: "Not found" })

    await assert.rejects(loadPublicForm(BASE, { formId: FORM }, "", impl), (err: unknown) => {
      return err instanceof ApiError && err.status === 404 && err.code === "application_form_not_found"
    })
  })

  it("a página publicada vira o site do construtor, sem nota, pesos nem regras", () => {
    const form = publicFormToForm(page)

    assert.equal(form.id, FORM)
    assert.equal(form.status, "publicado")
    assert.deepEqual(form.questions, [{ id: "q1", type: "text", title: "Seu nicho?", required: true }])
    assert.equal(form.site?.entryPageId, "p1")
    assert.deepEqual(form.site?.rules, [])
    assert.equal(form.site?.fallbackPageId, "")
    assert.equal(form.site?.theme.primary, "#112233")
    assert.equal(form.site?.theme.logo, "https://cdn.example.com/logo.png")
  })

  it("começar sem sessão redireciona para /login?return=/lp/<id>", () => {
    const lock = publicPageLock(null, "anonymous", `/lp/${FORM}`, "")

    assert.equal(lock.locked, true)
    assert.equal(lock.message, "forms.loginToApply")
    const href = new URL(lock.loginHref ?? "", BASE)
    assert.equal(href.pathname, "/login")
    assert.equal(href.searchParams.get("return"), `/lp/${FORM}`)
  })

  it("o return do login leva as UTMs da visita", () => {
    const lock = publicPageLock(null, "anonymous", `/lp/${FORM}`, "?utm_source=ig")

    assert.equal(new URL(lock.loginHref ?? "", BASE).searchParams.get("return"), `/lp/${FORM}?utm_source=ig`)
  })

  it("notice=brand_suspended mostra candidaturas pausadas e esconde o botão de envio", () => {
    for (const viewer of ["anonymous", "creator"] as const) {
      const lock = publicPageLock("brand_suspended", viewer, `/lp/${FORM}`, "")

      assert.equal(lock.locked, true)
      assert.equal(lock.message, "forms.brandSuspended")
      assert.equal(lock.loginHref, undefined)
    }
  })

  it("Creator logado responde e envia pela página", () => {
    const lock = publicPageLock(null, "creator", `/lp/${FORM}`, "")

    assert.equal(lock.locked, false)
    assert.equal(lock.loginHref, undefined)
  })

  it("notice=closed mostra que não aceita mais candidaturas", () => {
    const lock = publicPageLock("closed", "anonymous", `/lp/${FORM}`, "")

    assert.equal(lock.locked, true)
    assert.equal(lock.message, "forms.noLongerAccepting")
    assert.equal(lock.loginHref, undefined)
  })

  it("link de Campanha Privada mostra indisponível e o caminho pela Marca", () => {
    const lock = publicPageLock("campaign_unavailable", "creator", `/lp/campaign/${CAMPAIGN}`, "", FORM)

    assert.deepEqual(lock, { locked: true, message: "forms.campaignUnavailable", brandHref: `/lp/${FORM}` })
  })

  it("a Marca vê a prévia, sem login", () => {
    const lock = publicPageLock(null, "brand", `/lp/${FORM}`, "")

    assert.deepEqual(lock, { locked: true, preview: true, message: "forms.previewMode" })
  })
})
