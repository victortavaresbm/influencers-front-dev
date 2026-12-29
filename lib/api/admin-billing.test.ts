import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { closingStateParam, downloadInvoice, listAdminClosings, mergePage, type AdminClosing } from "./admin-billing"
import { ApiError, type ApiContext } from "./client"

const ctx: ApiContext = { baseUrl: "https://api.example.com", token: "tok", marcaId: null }

function gateway(status = 200, body: unknown = {}) {
  const calls: { call: string; headers: Record<string, string> }[] = []
  const impl = (async (url: string, init: RequestInit) => {
    const { pathname, search } = new URL(url)
    calls.push({ call: `${init.method} ${pathname}${search}`, headers: init.headers as Record<string, string> })
    return new Response(JSON.stringify(body), { status })
  }) as unknown as typeof fetch
  return { calls, impl }
}

const closing = (id: string): AdminClosing => ({
  id,
  marcaId: "m1",
  referenceMonth: "2027-06",
  state: "approved",
  totalCents: 160_000,
  revision: 1,
  approvalDueOn: "2027-07-05",
  legalName: "Marca Exemplo Ltda",
  cnpj: "11222333000181",
  billingEmail: "financeiro@marca.example",
  lines: [],
  invoices: [],
  charges: [],
})

describe("listAdminClosings", () => {
  it("lista os Fechamentos de todas as Marcas na situação pedida, sem Marca no cabeçalho", async () => {
    const { calls, impl } = gateway(200, { closings: [closing("c1")], nextCursor: "abc=" })
    const page = await listAdminClosings(ctx, { state: "approved" }, impl)
    assert.deepEqual(page, { closings: [closing("c1")], nextCursor: "abc=" })
    assert.equal(calls[0].call, "GET /v1/finance/admin/closings?state=approved")
    assert.equal(calls[0].headers["X-Marca-Id"], undefined)
  })

  it("pede a página seguinte pelo cursor", async () => {
    const { calls, impl } = gateway(200, { closings: [], nextCursor: null })
    const page = await listAdminClosings(ctx, { state: "paid", cursor: "abc=" }, impl)
    assert.equal(calls[0].call, "GET /v1/finance/admin/closings?state=paid&cursor=abc%3D")
    assert.deepEqual(page, { closings: [], nextCursor: undefined })
  })

  it("repassa o código de erro da API", async () => {
    const { impl } = gateway(400, { code: "invalid_cursor" })
    await assert.rejects(
      listAdminClosings(ctx, { state: "open" }, impl),
      (err) => err instanceof ApiError && err.code === "invalid_cursor"
    )
  })
})

describe("mergePage", () => {
  it("acrescenta a página seguinte sem repetir um Fechamento", () => {
    assert.deepEqual(mergePage([closing("c1")], [closing("c1"), closing("c2")]).map((c) => c.id), ["c1", "c2"])
  })
})

describe("closingStateParam", () => {
  it("começa nos aprovados quando o valor do filtro não é uma situação", () => {
    assert.equal(closingStateParam("paid"), "paid")
    assert.equal(closingStateParam(null), "approved")
  })
})

describe("downloadInvoice", () => {
  it("baixa o arquivo da nota de um Fechamento", async () => {
    const { calls, impl } = gateway(200, "arquivo")
    const file = await downloadInvoice(ctx, "c1", "i1", impl)
    assert.equal(calls[0].call, "GET /v1/finance/admin/closings/c1/invoices/i1")
    assert.equal(await file.blob.text(), '"arquivo"')
  })
})
