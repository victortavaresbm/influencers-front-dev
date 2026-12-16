import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { ApiError, type HttpMethod } from "../api/client"
import { setDefaultApplicationForm, type ApiFormContent, type ApplicationFormView } from "../api/application-forms"
import { defaultSite, DEFAULT_FORM_COLOR } from "../mock-data/form-site"
import { canPublish, createQuestion, type ApplicationForm } from "../mock-data/forms"
import { apiErrorMessage } from "../api/errors"
import { archiveForm, canSetDefault, createForm, formWarningText, fromView, listForms, listSections, listTemplates, publishForm, saveForm, toContent, withDefaultForm } from "./form-api"

const MARCA = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b"
const FORM = "0193a1b2-0000-7e5f-8a9b-0c1d2e3f4a5b"
const OWNER = { organizationId: MARCA, organizationName: "Loja Teste" }

function view(patch: Partial<ApplicationFormView> = {}): ApplicationFormView {
  return {
    id: FORM,
    name: "Seleção de verão",
    status: "draft",
    isDefault: false,
    version: 1,
    currentVersion: null,
    createdAt: "2026-12-10T12:00:00Z",
    updatedAt: "2026-12-11T12:00:00Z",
    ...patch,
  }
}

function localForm(questionCount = 1, version = 3): ApplicationForm {
  const questions = Array.from({ length: questionCount }, (_, i) => createQuestion("short_text", { title: `Pergunta ${i + 1}` }))
  return {
    ...fromView(view({ version }), OWNER),
    questions,
    site: defaultSite(DEFAULT_FORM_COLOR, questions.map((question) => question.id)),
  }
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

describe("formulários de candidatura pela API (front#63)", () => {
  it("lista vem de GET /v1/identity/marca/application-forms", async () => {
    const published = view({ id: "0193a1b2-1111-7e5f-8a9b-0c1d2e3f4a5b", name: "Padrão", status: "published", isDefault: true, version: 4 })
    const { calls, request } = fakeRequest([{ applicationForms: [view(), published] }])

    const forms = await listForms(request, OWNER)

    assert.deepEqual(calls, [{ method: "GET", path: "/v1/identity/marca/application-forms", body: undefined }])
    assert.deepEqual(
      forms.map((form) => [form.id, form.title, form.status, form.version, form.isDefault, form.organizationId]),
      [
        [FORM, "Seleção de verão", "rascunho", 1, false, MARCA],
        [published.id, "Padrão", "publicado", 4, true, MARCA],
      ],
    )
  })

  it("salvar envia o conteúdo com a versão e trata 409 de conflito", async () => {
    const form = localForm(1, 3)
    const content = toContent(form)
    const { calls, request } = fakeRequest([
      { ...view({ version: 4 }), content, warnings: [] },
      new ApiError(409, "application_form_version_conflict"),
    ])

    const saved = await saveForm(request, form)
    assert.equal(saved.status, "saved")
    assert.equal(calls[0].method, "PUT")
    assert.equal(calls[0].path, `/v1/identity/marca/application-forms/${FORM}`)
    const body = calls[0].body as { name: string; version: number; content: ApiFormContent }
    assert.equal(body.version, 3)
    assert.equal(body.name, "Seleção de verão")
    assert.equal(body.content.pages.length, 3)
    assert.equal(body.content.questions[0].id, form.questions[0].id)
    assert.equal(body.content.flow.entryPageId, form.site?.entryPageId)
    if (saved.status === "saved") assert.equal(saved.form.version, 4)

    const local = { ...form, version: 4, title: "editado aqui" }
    const before = structuredClone(local)
    const conflict = await saveForm(request, local)
    assert.deepEqual(conflict, { status: "conflict" })
    assert.deepEqual(local, before)
  })

  it("422 application_form_forbidden_question marca a pergunta", async () => {
    const form = localForm(2)
    const asked = form.questions[1]
    const problem = { code: "application_form_forbidden_question", field: asked.id }
    const { request } = fakeRequest([new ApiError(422, problem.code, "Pergunta proibida", problem)])

    const result = await saveForm(request, form)

    const formPage = form.site?.pages.find((page) => page.kind === "form")
    assert.deepEqual(result, { status: "invalid", code: problem.code, questionId: asked.id, pageId: formPage?.id })
  })

  it("aviso long_form mostra o alerta e deixa publicar", async () => {
    const form = localForm(9)
    const { request } = fakeRequest([{ ...view({ version: 4 }), content: toContent(form), warnings: ["long_form"] }])

    const result = await saveForm(request, form)

    assert.equal(result.status, "saved")
    if (result.status !== "saved") return
    assert.deepEqual(result.warnings, ["long_form"])
    assert.match(formWarningText("long_form"), /9|mais de 8/)
    assert.equal(canPublish(result.form), true)
  })

  it("409 application_form_in_use lista as Campanhas", async () => {
    const used = ["0193a1b2-aaaa-7e5f-8a9b-0c1d2e3f4a5b", "0193a1b2-bbbb-7e5f-8a9b-0c1d2e3f4a5b"]
    const problem = { code: "application_form_in_use", campaignIds: used }
    const { calls, request } = fakeRequest([
      new ApiError(409, problem.code, "Formulário em uso", problem),
      { id: used[0], name: "Black Friday", status: "OPEN", updatedAt: "2026-12-01T00:00:00Z", version: 2 },
      new ApiError(404, "campaign_not_found"),
    ])

    const result = await archiveForm(request, FORM)

    assert.equal(calls[0].method, "POST")
    assert.equal(calls[0].path, `/v1/identity/marca/application-forms/${FORM}/archive`)
    assert.deepEqual(calls.slice(1).map((call) => call.path), used.map((id) => `/v1/gamification/marca/campaigns/${id}`))
    assert.deepEqual(result, {
      status: "in_use",
      campaigns: [
        { id: used[0], name: "Black Friday" },
        { id: used[1], name: null },
      ],
    })
  })

  it("arquivar o formulário padrão responde is_default e outros erros sobem", async () => {
    const { request } = fakeRequest([new ApiError(409, "application_form_is_default"), new ApiError(0, "network_error")])

    assert.deepEqual(await archiveForm(request, FORM), { status: "is_default" })
    await assert.rejects(archiveForm(request, FORM), (err: unknown) => err instanceof ApiError && err.code === "network_error")
  })

  it("o conteúdo volta igual ao site, com a ação vazia fora do JSON", () => {
    const form = localForm(1)
    const site = form.site!
    const landing = site.pages[0]
    landing.blocks = [...landing.blocks, { id: "blk_vazio", type: "button", label: "Ver", style: "solid", align: "center", action: { kind: "none" } }]

    const content = toContent(form)
    const sent = content.pages[0].blocks.find((block) => block.id === "blk_vazio")
    assert.equal(sent && "action" in sent, false)

    const back = fromView({ ...view(), content: JSON.parse(JSON.stringify(content)) }, OWNER)
    assert.deepEqual(back.site, JSON.parse(JSON.stringify(site)))
    assert.deepEqual(back.questions, JSON.parse(JSON.stringify(form.questions)))
  })

  it("criar grava o modelo escolhido logo depois do POST", async () => {
    const form = localForm(1)
    const { calls, request } = fakeRequest([view(), { ...view({ version: 2 }), content: toContent(form), warnings: [] }])

    const created = await createForm(request, OWNER, "Seleção de verão", { questions: form.questions, site: form.site })

    assert.deepEqual(calls.map((call) => [call.method, call.path]), [
      ["POST", "/v1/identity/marca/application-forms"],
      ["PUT", `/v1/identity/marca/application-forms/${FORM}`],
    ])
    assert.deepEqual(calls[0].body, { name: "Seleção de verão" })
    assert.equal((calls[1].body as { version: number }).version, 1)
    assert.equal(created.version, 2)
    assert.equal(created.questions.length, 1)
  })
})

describe("publicar formulário, modelos e seções pela API (front#64)", () => {
  it("publicar com 422 application_form_flow_open destaca a página", async () => {
    const form = localForm(1, 3)
    const thanks = form.site!.pages[form.site!.pages.length - 1].id
    const { calls, request } = fakeRequest([
      { ...view({ version: 4 }), content: toContent(form), warnings: [] },
      new ApiError(422, "application_form_flow_open", undefined, { code: "application_form_flow_open", field: thanks }),
    ])

    const result = await publishForm(request, form)

    assert.deepEqual(calls.map((call) => [call.method, call.path]), [
      ["PUT", `/v1/identity/marca/application-forms/${FORM}`],
      ["POST", `/v1/identity/marca/application-forms/${FORM}/publish`],
    ])
    assert.deepEqual(calls[1].body, { version: 4 })
    assert.deepEqual(result, { status: "invalid", code: "application_form_flow_open", pageId: thanks, version: 4 })
  })

  it("publicar com sucesso mostra o link público /lp/<id> para copiar", async () => {
    const form = localForm(1, 3)
    const { request } = fakeRequest([
      { ...view({ version: 4 }), content: toContent(form), warnings: [] },
      { ...view({ status: "published", version: 4, currentVersion: 1 }), content: toContent(form), warnings: ["long_form"] },
    ])

    const result = await publishForm(request, form)

    assert.equal(result.status, "published")
    if (result.status !== "published") return
    assert.equal(result.link, `/lp/${FORM}`)
    assert.equal(result.form.status, "publicado")
    assert.equal(result.form.version, 4)
    assert.deepEqual(result.warnings, ["long_form"])
  })

  it("publicar não chama o publish quando salvar dá conflito", async () => {
    const { calls, request } = fakeRequest([new ApiError(409, "application_form_version_conflict")])

    const result = await publishForm(request, localForm())

    assert.deepEqual(result, { status: "conflict" })
    assert.equal(calls.length, 1)
  })

  it("modelos e seções vêm da API", async () => {
    const content: ApiFormContent = {
      pages: [
        { id: "pg_intro", name: "Início", kind: "landing", final: false, blocks: [{ id: "blk_1", type: "button", label: "Começar", action: { kind: "page", pageId: "pg_form" } }] },
        { id: "pg_form", name: "Perguntas", kind: "form", final: true, blocks: [{ id: "blk_2", type: "field", questionId: "q_nicho" }] },
      ],
      questions: [{ id: "q_nicho", type: "short_text", title: "Qual o seu nicho?", required: true, match: { weight: 0 } }],
      theme: { primary: "#be185d" },
      flow: { entryPageId: "pg_intro", rules: [] },
    }
    const { calls, request } = fakeRequest([
      { templates: [{ id: "beleza-quiz", name: "Beleza · Quiz", market: "Beleza", variation: "quiz", tagline: "Quiz rápido", accent: "#be185d", content }] },
      { sections: [{ id: "hero-dark", name: "Destaque escuro", description: "Banner escuro", category: "hero", blocks: [{ id: "blk_00000001", type: "heading", text: "Olá", size: "lg", align: "center" }] }] },
    ])

    const templates = await listTemplates(request)
    const sections = await listSections(request)

    assert.deepEqual(calls.map((call) => [call.method, call.path]), [
      ["GET", "/v1/identity/marca/application-forms/templates"],
      ["GET", "/v1/identity/marca/application-forms/sections"],
    ])
    assert.deepEqual(
      templates.map((template) => [template.id, template.name, template.market, template.variation, template.accent]),
      [["beleza-quiz", "Beleza · Quiz", "Beleza", "quiz", "#be185d"]],
    )
    assert.equal(templates[0].site.entryPageId, "pg_intro")
    assert.deepEqual(templates[0].questions.map((question) => question.title), ["Qual o seu nicho?"])
    assert.deepEqual(
      sections.map((section) => [section.id, section.name, section.category, section.blocks.map((block) => block.type)]),
      [["hero-dark", "Destaque escuro", "hero", ["heading"]]],
    )
  })
})

describe("formulário padrão da Marca (front#128)", () => {
  const form = (id: string, patch: Partial<ApplicationFormView> = {}) => fromView(view({ id, status: "published", ...patch }), OWNER)

  it("a ação aparece só em formulário publicado que não é o padrão", () => {
    assert.equal(canSetDefault(form("a")), true)
    assert.equal(canSetDefault(form("a", { isDefault: true })), false)
    assert.equal(canSetDefault(form("a", { status: "draft" })), false)
    assert.equal(canSetDefault(form("a", { status: "archived" })), false)
  })

  it("depois da troca, só o novo aparece como padrão", async () => {
    const forms = [form("a", { isDefault: true }), form("b"), form("c")]
    const { calls, request } = fakeRequest([view({ id: "b", status: "published", isDefault: true })])

    await setDefaultApplicationForm(request, "b")
    const next = withDefaultForm(forms, "b")

    assert.deepEqual(calls, [{ method: "POST", path: "/v1/identity/marca/application-forms/b/default", body: undefined }])
    assert.deepEqual(next.map((item) => [item.id, item.isDefault]), [["a", false], ["b", true], ["c", false]])
  })

  it("a troca não mexe no padrão de outra Marca", () => {
    const other = { ...form("x", { isDefault: true }), organizationId: "outra-marca" }

    const next = withDefaultForm([other, form("a", { isDefault: true }), form("b")], "b")

    assert.deepEqual(next.map((item) => [item.id, item.isDefault]), [["x", true], ["a", false], ["b", true]])
  })

  it("erro application_form_not_published mostra mensagem própria", async () => {
    const { request } = fakeRequest([new ApiError(409, "application_form_not_published")])
    const err = await setDefaultApplicationForm(request, FORM).then(() => null, (reason: unknown) => reason)

    const message = apiErrorMessage((key) => key, err)

    assert.equal(message, "forms.setDefaultNotPublished")
  })
})
