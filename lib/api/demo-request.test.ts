import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { ApiError, type ApiContext } from "./client"
import { BRAND_LEAD_PATH, type BrandLeadStatus } from "./lead-status"
import {
  DEMO_REQUEST_PATH,
  demoRequestFieldError,
  demoRequestMissing,
  demoRequestView,
  emptyDemoRequestForm,
  requestDemo,
  toDemoRequest,
  type DemoRequestForm,
} from "./demo-request"
import { demoCall } from "../brand-access"

const MARCA = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b"
const ctx: ApiContext = { baseUrl: "https://api.example.com", token: "tok", marcaId: MARCA }

const lead: BrandLeadStatus = { status: "lead", canRequestDemo: true }
const requested: BrandLeadStatus = { status: "demo_requested", canRequestDemo: false }

const filled: DemoRequestForm = {
  ...emptyDemoRequestForm(),
  role: " Gerente de marketing ",
  segment: "Moda",
  salesChannel: "shopify",
  worksWithCreators: "no",
  currentManagement: "Planilha",
  mainChallenge: "Achar creators",
  goal: "Vender mais",
  startWithin: "30d",
}

type Call = { method: string; path: string; headers: Record<string, string>; body: unknown }

// Answers each call with the next queued reply.
function gateway(replies: [number, unknown][]) {
  const calls: Call[] = []
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({
      method: String(init.method),
      path: new URL(url).pathname,
      headers: init.headers as Record<string, string>,
      body: init.body ? JSON.parse(String(init.body)) : undefined,
    })
    const [status, body] = replies.shift() ?? [500, { code: "unexpected" }]
    return new Response(JSON.stringify(body), { status })
  }) as unknown as typeof fetch
  return { calls, impl }
}

describe("pedido de demonstração", () => {
  it("envia os obrigatórios e os opcionais com undisclosed", async () => {
    assert.deepEqual(demoRequestMissing(filled), [])
    const { calls, impl } = gateway([[201, requested]])
    await requestDemo(ctx, toDemoRequest(filled), impl)

    assert.equal(`${calls[0].method} ${calls[0].path}`, `POST ${DEMO_REQUEST_PATH}`)
    assert.equal(calls[0].headers["X-Marca-Id"], MARCA)
    assert.deepEqual(calls[0].body, {
      role: "Gerente de marketing",
      segment: "Moda",
      salesChannel: "shopify",
      worksWithCreators: "no",
      currentManagement: "Planilha",
      mainChallenge: "Achar creators",
      goal: "Vender mais",
      startWithin: "30d",
      revenueRange: "undisclosed",
      ordersRange: "undisclosed",
      averageTicketRange: "undisclosed",
      creatorBudgetRange: "undisclosed",
      referralSource: "undisclosed",
    })
  })

  it("formulário vazio aponta todos os obrigatórios, na ordem da tela", () => {
    assert.deepEqual(demoRequestMissing(emptyDemoRequestForm()), [
      "role",
      "segment",
      "salesChannel",
      "worksWithCreators",
      "currentManagement",
      "mainChallenge",
      "goal",
      "startWithin",
    ])
  })

  it("texto livre acima de 500 caracteres marca o campo", () => {
    assert.deepEqual(demoRequestMissing({ ...filled, goal: "x".repeat(501) }), ["goal"])
    assert.deepEqual(demoRequestMissing({ ...filled, goal: "x".repeat(500) }), [])
  })

  it("salesChannel other exige salesChannelOther", () => {
    const other: DemoRequestForm = { ...filled, salesChannel: "other" }
    assert.deepEqual(demoRequestMissing({ ...other, salesChannelOther: "  " }), ["salesChannelOther"])
    assert.deepEqual(demoRequestMissing({ ...other, salesChannelOther: " Loja própria " }), [])
    assert.equal(toDemoRequest({ ...other, salesChannelOther: " Loja própria " }).salesChannelOther, "Loja própria")
    // Another channel drops what was typed before.
    assert.equal(toDemoRequest({ ...filled, salesChannelOther: "Loja própria" }).salesChannelOther, undefined)
  })

  it("worksWithCreators yes exige creatorsRange", () => {
    const yes: DemoRequestForm = { ...filled, worksWithCreators: "yes" }
    assert.deepEqual(demoRequestMissing(yes), ["creatorsRange"])
    assert.deepEqual(demoRequestMissing({ ...yes, creatorsRange: "11-50" }), [])
    assert.equal(toDemoRequest({ ...yes, creatorsRange: "11-50" }).creatorsRange, "11-50")
    // "no" drops the range picked before.
    assert.equal(toDemoRequest({ ...filled, creatorsRange: "11-50" }).creatorsRange, undefined)
  })

  it("400 invalid_body com field marca o campo", async () => {
    const { impl } = gateway([[400, { code: "invalid_body", title: "Invalid body", field: "goal" }]])
    const err = await requestDemo(ctx, toDemoRequest(filled), impl).catch((e: unknown) => e)

    assert.ok(err instanceof ApiError)
    assert.equal(err.field, "goal")
    assert.equal(demoRequestFieldError(err), "goal")
    // A field the form does not have, or no field, points at nothing.
    assert.equal(demoRequestFieldError(new ApiError(400, "invalid_body", undefined, { field: "plan" })), null)
    assert.equal(demoRequestFieldError(new ApiError(400, "invalid_body")), null)
  })

  it("201 mostra a confirmação do contato pelo WhatsApp e some o botão", async () => {
    assert.equal(demoRequestView("owner", lead, null), "form")
    const { impl } = gateway([[201, requested]])
    const status = await requestDemo(ctx, toDemoRequest(filled), impl)

    assert.deepEqual(status, requested)
    assert.equal(demoRequestView("owner", status, null), "sent")
    assert.equal(demoCall(status), "sent")
  })

  it("409 demo_already_requested mostra pedido enviado", async () => {
    const { calls, impl } = gateway([
      [409, { code: "demo_already_requested", title: "Demo already requested" }],
      [200, requested],
    ])
    const status = await requestDemo(ctx, toDemoRequest(filled), impl)

    assert.equal(`${calls[1].method} ${calls[1].path}`, `GET ${BRAND_LEAD_PATH}`)
    assert.equal(demoRequestView("owner", status, null), "sent")
    assert.equal(demoCall(status), "sent")
  })

  it("Marca recusada ou liberada não vê o formulário", () => {
    assert.equal(demoRequestView("owner", { status: "not_released", canRequestDemo: false }, null), "closed")
    assert.equal(demoRequestView("owner", { status: "released", canRequestDemo: false }, null), "closed")
  })

  it("403 owner_required: Manager não vê o formulário", () => {
    assert.equal(demoRequestView("manager", lead, null), "owner_required")
    // The role changed after the list loaded: the gateway answer wins.
    assert.equal(demoRequestView("owner", lead, new ApiError(403, "owner_required")), "owner_required")
    // A Manager still sees that the request went.
    assert.equal(demoRequestView("manager", requested, null), "sent")
  })
})
