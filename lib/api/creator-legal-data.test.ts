import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { ApiError, apiFetch, type ApiContext, type HttpMethod } from "./client"
import {
  emptyPaymentForm,
  loadLegalData,
  maskedPixLabel,
  paymentFormFrom,
  paymentMissing,
  paymentStepError,
  savedState,
  savePayment,
  toPaymentRequest,
  type StoredLegalData,
} from "./creator-legal-data"

const ctx: ApiContext = { baseUrl: "https://api.example.com", token: "tok", marcaId: null }
const CNPJ = "11.222.333/0001-81"
const CPF = "529.982.247-25"

const stored = (overrides: Partial<StoredLegalData> = {}): StoredLegalData => ({
  cpf: "52998224725",
  address: { postalCode: "01310100", street: "Av Paulista", number: "1", complement: null, district: "Bela Vista", city: "São Paulo", state: "SP", country: "BR" },
  cnpj: null,
  noCnpj: true,
  civilName: null,
  personType: null,
  corporateName: null,
  deliveryAddress: null,
  pix: null,
  ...overrides,
})

function recorder(...answers: { body?: unknown; status?: number }[]) {
  const calls: { method: string; url: string; body?: unknown }[] = []
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push({ method: init.method ?? "GET", url, body: typeof init.body === "string" ? JSON.parse(init.body) : undefined })
    const answer = answers[Math.min(calls.length - 1, answers.length - 1)]
    const status = answer.status ?? 200
    return new Response(answer.body === undefined || status === 204 ? null : JSON.stringify(answer.body), {
      status,
      headers: { "Content-Type": status < 400 ? "application/json" : "application/problem+json" },
    })
  }) as unknown as typeof fetch
  const request = <T,>(method: HttpMethod, path: string, body?: unknown) => apiFetch<T>(ctx, method, path, body, fetchImpl) as Promise<T>
  return { calls, request }
}

const filled = () => ({
  ...emptyPaymentForm(),
  civilName: "Ana Souza",
  personType: "PF" as const,
  pixType: "EMAIL" as const,
  pixKey: "ana@example.com",
})

describe("Creator payment data", () => {
  it("PJ exige CNPJ e razão social", () => {
    const pj = { ...filled(), personType: "PJ" as const }
    assert.deepEqual(paymentMissing(pj, stored()), ["corporateName", "cnpj"])
    assert.deepEqual(paymentMissing({ ...pj, corporateName: "Ana Ltda", cnpj: "123" }, stored()), ["cnpj"])
    assert.deepEqual(paymentMissing({ ...pj, corporateName: "Ana Ltda", cnpj: CNPJ }, stored()), [])
    // The CNPJ already stored counts.
    assert.deepEqual(paymentMissing({ ...pj, corporateName: "Ana Ltda" }, stored({ cnpj: "11222333000181", noCnpj: false })), [])
    // PF needs neither.
    assert.deepEqual(paymentMissing(filled(), stored()), [])
    // The server's 422s map to their fields too.
    assert.equal(paymentStepError(new ApiError(422, "cnpj_required"))?.field, "cnpj")
    assert.equal(paymentStepError(new ApiError(422, "corporate_name_required"))?.field, "corporateName")
  })

  it("exige nome civil, tipo, e Pix quando ainda não há um salvo", () => {
    assert.deepEqual(paymentMissing(emptyPaymentForm(), stored()), ["civilName", "personType", "pix"])
    const withPix = stored({ pix: { type: "EMAIL", maskedKey: "****.com" } })
    assert.deepEqual(paymentMissing({ ...filled(), pixKey: "" }, withPix), [])
    assert.deepEqual(paymentMissing({ ...filled(), pixKey: "not-an-email" }, stored()), ["pix"])
    assert.deepEqual(paymentMissing({ ...filled(), pixType: "CPF", pixKey: CPF }, stored()), [])
    assert.deepEqual(paymentMissing({ ...filled(), pixType: "CPF", pixKey: "111.111.111-11" }, stored()), ["pix"])
    assert.deepEqual(paymentMissing(filled(), stored({ address: null })), ["address"])
    assert.deepEqual(paymentMissing(filled(), stored({ noCnpj: false })), ["cnpjChoice"])
  })

  it("Pix aparece mascarado depois de salvo", async () => {
    const { calls, request } = recorder({ body: stored({ civilName: "Ana Souza", personType: "PF", pix: { type: "EVP", maskedKey: "****1a2b" } }) })
    const data = await loadLegalData(request)
    assert.equal(calls[0].url, "https://api.example.com/v1/finance/me/creator/legal-data")
    assert.equal(maskedPixLabel(data?.pix ?? null), "EVP ****1a2b")
    assert.equal(maskedPixLabel(null), null)
    // The form never carries the stored key back: only what the Creator types.
    const form = paymentFormFrom(data)
    assert.equal(form.pixKey, "")
    assert.equal(form.civilName, "Ana Souza")
    assert.equal(JSON.stringify(form).includes("1a2b"), false)
  })

  it("sem dados salvos o carregamento vem vazio", async () => {
    const { request } = recorder({ status: 404, body: { code: "creator_legal_data_not_found", title: "x" } })
    assert.equal(await loadLegalData(request), null)
    const { request: failing } = recorder({ status: 500, body: { code: "boom", title: "x" } })
    await assert.rejects(loadLegalData(failing))
  })

  it("salvar reenvia CPF, endereço e CNPJ junto do bloco de pagamento", async () => {
    const { calls, request } = recorder({ status: 204 })
    const form = { ...filled(), personType: "PJ" as const, corporateName: " Ana Ltda ", cnpj: CNPJ, civilName: " Ana Souza " }
    await savePayment(request, form, stored())
    assert.equal(calls[0].method, "PUT")
    assert.deepEqual(calls[0].body, {
      cpf: "52998224725",
      address: { postalCode: "01310100", street: "Av Paulista", number: "1", district: "Bela Vista", city: "São Paulo", state: "SP", country: "BR" },
      cnpj: "11222333000181",
      civilName: "Ana Souza",
      personType: "PJ",
      corporateName: "Ana Ltda",
      deliveryAddress: null,
      pix: { type: "EMAIL", key: "ana@example.com" },
    })
  })

  it("PF mantém a escolha de CNPJ guardada e sem Pix novo não manda pix", () => {
    const body = toPaymentRequest({ ...filled(), pixKey: "", corporateName: "ignorada" }, stored({ cnpj: "11222333000181", noCnpj: false, pix: { type: "EMAIL", maskedKey: "****.com" } }))
    assert.equal(body.cnpj, "11222333000181")
    assert.equal("noCnpj" in body, false)
    assert.equal("pix" in body, false)
    assert.equal(body.corporateName, null)
    assert.equal(toPaymentRequest(filled(), stored()).noCnpj, true)
  })

  it("endereço de entrega vai quando informado", () => {
    const delivery = { postalCode: "20040-020", street: "Rua A", number: "2", complement: "ap 1", district: "Centro", city: "Rio", state: "rj" }
    const body = toPaymentRequest({ ...filled(), receivesProducts: true, deliveryAddress: delivery }, stored())
    assert.deepEqual(body.deliveryAddress, { postalCode: "20040020", street: "Rua A", number: "2", complement: "ap 1", district: "Centro", city: "Rio", state: "RJ", country: "BR" })
    assert.deepEqual(paymentMissing({ ...filled(), receivesProducts: true }, stored()), ["deliveryAddress"])
  })

  it("erros do pagamento apontam o campo e nunca citam outra conta", () => {
    assert.equal(paymentStepError(new ApiError(400, "invalid_pix_key"))?.field, "pix")
    assert.equal(paymentStepError(new ApiError(400, "address_incomplete", undefined, { field: "deliveryAddress" }))?.field, "deliveryAddress")
    assert.equal(paymentStepError(new ApiError(400, "payment_data_invalid"))?.field, "civilName")
    assert.equal(paymentStepError(new ApiError(500, "http_500")), null)
  })

  it("mostra o estado salvo sem declarar o cadastro completo", () => {
    assert.deepEqual(savedState(null), { civilName: null, personType: null, corporateName: null, hasAddress: false, hasCnpj: false, pix: null, hasDeliveryAddress: false })
    const full = savedState(stored({ civilName: "Ana", personType: "PJ", corporateName: "Ana Ltda", cnpj: "11222333000181", noCnpj: false, pix: { type: "EVP", maskedKey: "****1a2b" } }))
    assert.deepEqual(full, { civilName: "Ana", personType: "PJ", corporateName: "Ana Ltda", hasAddress: true, hasCnpj: true, pix: "EVP ****1a2b", hasDeliveryAddress: false })
    // No "complete"/"nothing pending" verdict exists on the browser side.
    assert.equal("complete" in full, false)
    assert.equal(JSON.stringify(full).includes("52998224725"), false)
  })
})
