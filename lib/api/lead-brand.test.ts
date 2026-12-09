import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { ApiError, type ApiContext } from "./client"
import { apiErrorMessage } from "./errors"
import { ME_BRANDS, type LeadBrand } from "./me"
import {
  emailVerificationPrompt,
  emptyLeadBrandForm,
  leadBrandFieldError,
  leadBrandMissing,
  registerLeadBrand,
  termsChanged,
  toSignUpLeadBrand,
  type LeadBrandForm,
} from "./lead-brand"
import { keepVisitOrigin, visitOrigin } from "../auth/visit-origin"

const ctx: ApiContext = { baseUrl: "https://api.example.com", token: "tok", marcaId: "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b" }
const NEW_BRAND = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5c"

const created: LeadBrand = {
  id: NEW_BRAND.toUpperCase(),
  name: "Loja Teste",
  address: "loja-teste",
  branding: { name: "Loja Teste", logoUrl: "", primaryColor: "#111111" },
  plan: "brand_lead",
  modules: ["social_listening"],
  leadStatus: "lead",
}

const filled: LeadBrandForm = {
  ...emptyLeadBrandForm(),
  brandName: "  Loja Teste ",
  whatsapp: " +55 51 99999-0000 ",
  website: " https://loja.test ",
  kind: "agency",
  cnpj: "11.222.333/0001-81",
  termsAccepted: true,
}

type Call = { method: string; path: string; headers: Record<string, string>; body: unknown }

// Answers each call with the next queued reply; anything after the queue is 201 with the new Marca.
function gateway(replies: [number, unknown][] = []) {
  const calls: Call[] = []
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({
      method: String(init.method),
      path: new URL(url).pathname,
      headers: init.headers as Record<string, string>,
      body: init.body ? JSON.parse(String(init.body)) : undefined,
    })
    const [status, body] = replies.shift() ?? [201, created]
    return new Response(JSON.stringify(body), { status })
  }) as unknown as typeof fetch
  return { calls, impl }
}

function memoryStorage() {
  const items = new Map<string, string>()
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  }
}

function deps(impl: typeof fetch) {
  const events: string[] = []
  return {
    events,
    deps: {
      refresh: async () => void events.push("refresh"),
      select: (id: string) => (events.push(`select ${id}`), true),
      wait: async () => void events.push("wait"),
      fetchImpl: impl,
    },
  }
}

async function failure(replies: [number, unknown][]) {
  const { impl } = gateway(replies)
  return registerLeadBrand(ctx, toSignUpLeadBrand(filled, "2026-12", null), deps(impl).deps).catch((err: unknown) => err)
}

const recordKey = (key: string) => key

describe("cadastro da Marca lead", () => {
  it("envia brandName, whatsapp, website, kind, cnpj, termsVersion e marketing", async () => {
    const { calls, impl } = gateway()
    await registerLeadBrand(ctx, toSignUpLeadBrand(filled, "2026-12", null), deps(impl).deps)

    assert.equal(`${calls[0].method} ${calls[0].path}`, `POST ${ME_BRANDS}`)
    assert.equal(calls[0].headers["X-Marca-Id"], undefined)
    assert.deepEqual(calls[0].body, {
      brandName: "Loja Teste",
      whatsapp: "+55 51 99999-0000",
      website: "https://loja.test",
      kind: "agency",
      cnpj: "11222333000181",
      termsVersion: "2026-12",
      marketing: false,
    })
  })

  it("marketing vem desmarcado e só vai true se marcado", () => {
    assert.equal(emptyLeadBrandForm().marketing, false)
    assert.equal(toSignUpLeadBrand(filled, "v1", null).marketing, false)
    assert.equal(toSignUpLeadBrand({ ...filled, marketing: true }, "v1", null).marketing, true)
  })

  it("source, utm e landingPage gravados antes do Clerk vão no corpo", async () => {
    const storage = memoryStorage()
    keepVisitOrigin(
      { referrer: "https://busca.test/?q=marcas", pathname: "/signup", search: `?as=brand&utm_source=newsletter&utm_medium=email&utm_campaign=${"x".repeat(600)}` },
      storage
    )
    // A later page of the same visit never overwrites the first one.
    keepVisitOrigin({ referrer: "https://outro.test", pathname: "/login", search: "?utm_source=outro" }, storage)

    const { calls, impl } = gateway()
    await registerLeadBrand(ctx, toSignUpLeadBrand(filled, "v1", visitOrigin(storage)), deps(impl).deps)

    const body = calls[0].body as Record<string, unknown>
    assert.equal(body.source, "https://busca.test/?q=marcas")
    assert.equal(body.landingPage, "/signup")
    assert.deepEqual(body.utm, { source: "newsletter", medium: "email", campaign: "x".repeat(500) })
  })

  it("visita sem referrer nem UTM manda só a página de entrada", () => {
    const storage = memoryStorage()
    keepVisitOrigin({ referrer: "", pathname: "/lp/" + "p".repeat(600), search: "" }, storage)
    const body = toSignUpLeadBrand(filled, "v1", visitOrigin(storage))
    assert.equal(body.source, undefined)
    assert.equal(body.utm, undefined)
    assert.equal(body.landingPage?.length, 500)
  })

  it("origem ilegível no sessionStorage não quebra o envio", () => {
    const storage = memoryStorage()
    storage.setItem("wesell-visit-origin", "{não é json")
    assert.equal(visitOrigin(storage), null)
  })

  it("bloqueia CNPJ alfanumérico e campos vazios antes de enviar", () => {
    assert.deepEqual(leadBrandMissing(emptyLeadBrandForm()), ["brandName", "whatsapp", "website", "kind", "cnpj", "terms"])
    assert.deepEqual(leadBrandMissing({ ...filled, cnpj: "12.ABC.345/01DE-35" }), ["cnpj"])
    assert.deepEqual(leadBrandMissing({ ...filled, cnpj: "11.222.333/0001-82" }), ["cnpj"])
    assert.deepEqual(leadBrandMissing(filled), [])
  })

  it("400 invalid_cnpj marca o campo CNPJ", async () => {
    const err = await failure([[400, { code: "invalid_cnpj" }]])
    assert.equal(leadBrandFieldError(err), "cnpj")
    assert.equal(leadBrandFieldError(new ApiError(400, "invalid_brand_name")), "brandName")
    assert.equal(leadBrandFieldError(new ApiError(0, "network_error")), null)
  })

  it("409 cnpj_taken orienta pedir acesso ao Dono sem revelar quem é", async () => {
    const err = await failure([[409, { code: "cnpj_taken", title: "Taken by Outra Marca", brandName: "Outra Marca", ownerEmail: "dono@outra.co" }]])
    const message = apiErrorMessage(recordKey, err)
    assert.equal(message, "api.error.cnpjTaken")
    assert.ok(!message.includes("Outra Marca") && !message.includes("dono@outra.co"))
    assert.equal(leadBrandFieldError(err), "cnpj")
  })

  it("409 terms_version_outdated recarrega os termos vigentes", async () => {
    const err = await failure([[409, { code: "terms_version_outdated" }]])
    assert.equal(termsChanged(err), true)
    assert.equal(termsChanged(new ApiError(409, "cnpj_taken")), false)
  })

  it("409 user_not_registered tenta de novo", async () => {
    const { calls, impl } = gateway([[409, { code: "user_not_registered" }]])
    const { events, deps: d } = deps(impl)
    const brand = await registerLeadBrand(ctx, toSignUpLeadBrand(filled, "v1", null), d)

    assert.equal(brand.id, created.id)
    assert.equal(calls.length, 2)
    assert.deepEqual(calls[1].body, calls[0].body)
    assert.deepEqual(events, ["wait", "refresh", `select ${NEW_BRAND}`])
  })

  it("409 user_not_registered desiste depois de algumas tentativas", async () => {
    const { calls, impl } = gateway(Array.from({ length: 10 }, () => [409, { code: "user_not_registered" }] as [number, unknown]))
    const err = await registerLeadBrand(ctx, toSignUpLeadBrand(filled, "v1", null), deps(impl).deps).catch((e: unknown) => e)
    assert.equal((err as ApiError).code, "user_not_registered")
    assert.equal(calls.length, 3)
  })

  it("201 recarrega as Marcas e seleciona a nova", async () => {
    const { impl } = gateway()
    const { events, deps: d } = deps(impl)
    const brand = await registerLeadBrand(ctx, toSignUpLeadBrand(filled, "v1", null), d)
    assert.equal(brand.leadStatus, "lead")
    assert.deepEqual(events, ["refresh", `select ${NEW_BRAND}`])
  })

  it("erro diferente não recarrega nem seleciona", async () => {
    const { calls, impl } = gateway([[403, { code: "email_not_verified" }]])
    const { events, deps: d } = deps(impl)
    const err = await registerLeadBrand(ctx, toSignUpLeadBrand(filled, "v1", null), d).catch((e: unknown) => e)
    assert.equal(apiErrorMessage(recordKey, err), "api.error.emailNotVerified")
    assert.equal(calls.length, 1)
    assert.deepEqual(events, [])
  })
})

describe("cadastro com e-mail não confirmado", () => {
  const notVerified = new ApiError(403, "email_not_verified")

  it("403 email_not_verified mostra o pedido de confirmação com reenvio", () => {
    assert.equal(apiErrorMessage(recordKey, notVerified), "api.error.emailNotVerified")
    assert.equal(emailVerificationPrompt(notVerified, "unverified"), "confirm")
    assert.equal(emailVerificationPrompt(notVerified, undefined), "confirm")
  })

  it("e-mail já confirmado no Clerk, mas não na identity, pede para tentar de novo depois", () => {
    assert.equal(emailVerificationPrompt(notVerified, "verified"), "wait")
  })

  it("outros erros não pedem confirmação", () => {
    assert.equal(emailVerificationPrompt(new ApiError(422, "invalid_cnpj"), "unverified"), null)
    assert.equal(emailVerificationPrompt(null, "unverified"), null)
  })

  it("depois de confirmar, tentar de novo reenvia o cadastro", async () => {
    // The identity learns of the confirmation from Clerk's webhook: the first retry may still be refused.
    const { calls, impl } = gateway([[403, { code: "email_not_verified" }]])
    const { events, deps: d } = deps(impl)
    const body = toSignUpLeadBrand(filled, "v1", null)
    const brand = await registerLeadBrand(ctx, body, { ...d, emailJustVerified: true })
    assert.equal(brand.id, NEW_BRAND.toUpperCase())
    assert.equal(calls.length, 2)
    assert.deepEqual(calls[1].body, calls[0].body)
    assert.deepEqual(events, ["wait", "refresh", `select ${NEW_BRAND}`])
  })

  it("e-mail ainda não confirmado na identity desiste depois de algumas tentativas", async () => {
    const { calls, impl } = gateway(Array.from({ length: 10 }, () => [403, { code: "email_not_verified" }] as [number, unknown]))
    const err = await registerLeadBrand(ctx, toSignUpLeadBrand(filled, "v1", null), { ...deps(impl).deps, emailJustVerified: true }).catch(
      (e: unknown) => e
    )
    assert.equal((err as ApiError).code, "email_not_verified")
    assert.equal(calls.length, 3)
  })
})
