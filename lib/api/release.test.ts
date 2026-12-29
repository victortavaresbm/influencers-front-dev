import { describe, it } from "node:test"
import assert from "node:assert/strict"
import {
  MODULE_KEYS,
  adminApi,
  billingErrorFields,
  billingForm,
  configureAndRelease,
  isUnreleased,
  knownBrand,
  parseBillingForm,
  releaseAttempt,
  releasePending,
  type BillingSetupInput,
} from "./admin"
import { ApiError, type ApiContext } from "./client"
import { defaultSeed, runSeed } from "../admin/seed"
import { ADMIN_ERRORS } from "../admin/errors"

const MARCA = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b"
const ctx: ApiContext = { baseUrl: "https://api.example.com", token: "tok", marcaId: null }
const RECORD = `/v1/identity/admin/brands/${MARCA}`
const SETUP = `/v1/finance/admin/brands/${MARCA}/billing-setup`
const wait = async () => {}

const BILLING: BillingSetupInput = {
  amountCents: 9900,
  platformFeeRate: 0.1,
  billingStartsOn: "2027-12-08",
  cnpj: "11222333000181",
  legalName: "Marca Exemplo Ltda",
  billingEmail: "financeiro@marca.example",
}

type Route = [RegExp, number, unknown]

function gateway(routes: Route[] = []) {
  const calls: { call: string; body?: unknown }[] = []
  const impl = (async (url: string, init: RequestInit) => {
    const call = `${init.method} ${new URL(url).pathname}`
    calls.push({ call, body: init.body ? JSON.parse(String(init.body)) : undefined })
    const route = routes.find(([pattern]) => pattern.test(call))
    const [status, body] = route ? [route[1], route[2]] : [200, {}]
    return new Response(JSON.stringify(body), { status })
  }) as unknown as typeof fetch
  return { calls, impl }
}

describe("brand record and CNPJ", () => {
  it("reads the record and changes the CNPJ on the identity", async () => {
    const { calls, impl } = gateway()
    await adminApi.getBrandRecord(ctx, MARCA, impl)
    await adminApi.changeCnpj(ctx, MARCA, BILLING.cnpj, impl)
    assert.deepEqual(calls, [
      { call: `GET ${RECORD}`, body: undefined },
      { call: `PUT ${RECORD}/cnpj`, body: { cnpj: BILLING.cnpj } },
    ])
  })

  it("asks for a valid CNPJ and sends it without punctuation", () => {
    const form = { ...billingForm(), amount: "99", feePercent: "10", billingStartsOn: "2027-12-08", legalName: "Marca Exemplo Ltda", billingEmail: "financeiro@marca.example" }
    assert.deepEqual(parseBillingForm(form, "").invalid, ["cnpj"])
    assert.deepEqual(parseBillingForm(form, "11.222.333/0001-80").invalid, ["cnpj"])
    assert.deepEqual(parseBillingForm(form, "11.222.333/0001-81").input, BILLING)
    assert.deepEqual(billingErrorFields(new ApiError(409, "cnpj_taken", "")), ["cnpj"])
  })
})

describe("Marca added by id", () => {
  const record = { id: MARCA, name: "Marca Exemplo", address: "marca-exemplo", status: "awaiting_release" as const, cnpj: BILLING.cnpj }

  it("keeps the status read from the identity, never the CNPJ", () => {
    assert.deepEqual(knownBrand(record, { name: "", address: "" }), { id: MARCA, name: "Marca Exemplo", address: "marca-exemplo", leadStatus: "awaiting_release" })
    assert.equal(knownBrand(record, { name: " Outro nome ", address: "" }).name, "Outro nome")
  })
})

describe("release of an unreleased Marca", () => {
  const release = [/release$/, 200, { id: MARCA, status: "released", plan: "", modules: [] }] as Route

  it("saves a new CNPJ on the identity, then the billing with it on the finance, then releases", async () => {
    const { calls, impl } = gateway([release])
    const saved: string[] = []
    await configureAndRelease(ctx, MARCA, BILLING, { plan: "", savedCnpj: "", onSaved: (part) => saved.push(part) }, impl, wait)
    assert.deepEqual(calls.map((c) => c.call), [`PUT ${RECORD}/cnpj`, `PUT ${SETUP}`, `POST ${RECORD}/release`])
    assert.deepEqual(calls[1].body, BILLING)
    assert.deepEqual(calls[2].body, { plan: "" })
    assert.deepEqual(saved, ["cnpj", "billing"])
  })

  it("leaves the identity alone when the CNPJ did not change", async () => {
    const { calls, impl } = gateway([release])
    await configureAndRelease(ctx, MARCA, BILLING, { plan: "", savedCnpj: BILLING.cnpj }, impl, wait)
    assert.deepEqual(calls.map((c) => c.call), [`PUT ${SETUP}`, `POST ${RECORD}/release`])
  })

  it("stops at the finance failure, telling that the CNPJ was already saved", async () => {
    const { calls, impl } = gateway([[/billing-setup$/, 502, { code: "billing_provider_rejected" }]])
    const saved: string[] = []
    await assert.rejects(configureAndRelease(ctx, MARCA, BILLING, { plan: "", savedCnpj: "", onSaved: (part) => saved.push(part) }, impl, wait))
    assert.deepEqual(saved, ["cnpj"])
    assert.equal(calls.length, 2)
  })

  it("does not touch the finance when the identity refuses the CNPJ", async () => {
    const { calls, impl } = gateway([[/cnpj$/, 409, { code: "cnpj_taken" }]])
    await assert.rejects(configureAndRelease(ctx, MARCA, BILLING, { plan: "", savedCnpj: "" }, impl, wait))
    assert.equal(calls.length, 1)
  })

  it("says which part is missing", () => {
    assert.match(releasePending({ cnpj: true, billing: false }, "erro."), /identity.*finance.*erro\./)
    assert.match(releasePending({ cnpj: true, billing: true }, "erro."), /liberação não foi confirmada.*erro\./)
    assert.equal(releasePending({ cnpj: false, billing: false }, "erro."), "erro.")
  })

  it("counts what each attempt saved: a saved billing does not carry over", async () => {
    const first = gateway([[/release$/, 502, { code: "unavailable" }]])
    const one = releaseAttempt()
    await assert.rejects(configureAndRelease(ctx, MARCA, BILLING, { plan: "", savedCnpj: "", onSaved: one.onSaved }, first.impl, wait))
    assert.deepEqual(one.saved, { cnpj: true, billing: true })

    // Another CNPJ: the identity takes it, the finance refuses.
    const second = gateway([[/billing-setup$/, 502, { code: "billing_provider_rejected" }]])
    const other = { ...BILLING, cnpj: "11444777000161" }
    const two = releaseAttempt(one.saved, other.cnpj, BILLING.cnpj)
    await assert.rejects(configureAndRelease(ctx, MARCA, other, { plan: "", savedCnpj: BILLING.cnpj, onSaved: two.onSaved }, second.impl, wait))
    assert.deepEqual(two.saved, { cnpj: true, billing: false })
    assert.match(releasePending(two.saved, "erro."), /falta a cobrança no finance/)
    assert.deepEqual(one.saved, { cnpj: true, billing: true })
  })

  it("does not claim a CNPJ the identity refused as saved", async () => {
    const other = { ...BILLING, cnpj: "11444777000161" }
    const { impl } = gateway([[/cnpj$/, 409, { code: "cnpj_taken" }]])
    const attempt = releaseAttempt({ cnpj: true, billing: false }, other.cnpj, BILLING.cnpj)
    await assert.rejects(configureAndRelease(ctx, MARCA, other, { plan: "", savedCnpj: BILLING.cnpj, onSaved: attempt.onSaved }, impl, wait))
    assert.deepEqual(attempt.saved, { cnpj: false, billing: false })
    assert.equal(releasePending(attempt.saved, "erro."), "erro.")
  })

  it("still counts a CNPJ saved before when the same one is sent again", () => {
    assert.deepEqual(releaseAttempt({ cnpj: true, billing: true }, BILLING.cnpj, BILLING.cnpj).saved, { cnpj: true, billing: false })
  })

  it("knows an unreleased Marca and names its refusals", () => {
    assert.equal(isUnreleased("awaiting_release"), true)
    assert.equal(isUnreleased("released"), false)
    assert.equal(isUnreleased(undefined), false)
    assert.ok(ADMIN_ERRORS.brand_awaiting_release)
    assert.doesNotMatch(ADMIN_ERRORS.brand_not_released, /lead/)
  })
})

describe("base data release", () => {
  const brand = { id: MARCA, name: "Marca Demo", address: "marca-demo", branding: {}, plan: "", modules: [], ownerInvitationId: "i" }
  const input = {
    ...defaultSeed("dono@example.com", new Date("2026-12-08T00:00:00Z")),
    terms: null,
    coinPrices: [],
    plans: [],
    packs: [],
    members: [{ email: "g@example.com", role: "manager" as const }],
  }

  it("creates the Marca, sets up its billing and releases it with every Module", async () => {
    const { calls, impl } = gateway([
      [/^POST \/v2\/identity\/admin\/brands$/, 201, brand],
      [/release$/, 200, { id: MARCA, status: "released", plan: "", modules: MODULE_KEYS }],
    ])
    const { steps, created } = await runSeed(ctx, input, undefined, impl, new Date("2026-12-08T00:00:00Z"), wait)

    assert.deepEqual(steps.map((s) => [s.key, s.status]), [["brand", "done"], ["release", "done"], ["coins", "done"], ["member:g@example.com", "done"]])
    assert.deepEqual(calls.find((c) => c.call === `PUT ${SETUP}`)?.body, {
      amountCents: 9900,
      platformFeeRate: 0.1,
      billingStartsOn: "2027-12-08",
      cnpj: "11222333000181",
      legalName: "Marca Demo Ltda",
      billingEmail: "financeiro@example.com",
    })
    assert.deepEqual(calls.find((c) => c.call === `POST ${RECORD}/release`)?.body, { plan: "", modules: [...MODULE_KEYS] })
    assert.equal(created.released, true)
    assert.deepEqual(created.brand?.modules, [...MODULE_KEYS])
  })

  it("waits for the finance notice before the release", async () => {
    let tries = 0
    const impl = (async (url: string, init: RequestInit) => {
      if (url.endsWith("/release") && tries++ === 0) return new Response(JSON.stringify({ code: "billing_setup_required" }), { status: 409 })
      const body = url.endsWith("/release") ? { plan: "", modules: [] } : init.method === "POST" && url.endsWith("/brands") ? brand : {}
      return new Response(JSON.stringify(body), { status: 200 })
    }) as unknown as typeof fetch
    const { created } = await runSeed(ctx, { ...input, brandCoins: 0, members: [] }, undefined, impl, undefined, wait)
    assert.equal(tries, 2)
    assert.equal(created.released, true)
  })

  it("skips the invitations when the release fails", async () => {
    const { calls, impl } = gateway([
      [/^POST \/v2\/identity\/admin\/brands$/, 201, brand],
      [/billing-setup$/, 502, { code: "billing_provider_rejected" }],
    ])
    const { steps, created } = await runSeed(ctx, input, undefined, impl, undefined, wait)
    assert.deepEqual(steps.map((s) => [s.key, s.status]), [["brand", "done"], ["release", "failed"], ["coins", "done"], ["member:g@example.com", "skipped"]])
    assert.equal(created.released, false)
    assert.ok(!calls.some((c) => c.call.endsWith("/release")))
  })
})
