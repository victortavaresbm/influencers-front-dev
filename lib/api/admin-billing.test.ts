import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  attachInvoice,
  canAttachInvoice,
  chargeDueOn,
  chargeErrorMessage,
  chargeStep,
  closingStateParam,
  downloadInvoice,
  fileRefused,
  rereadClosing,
  findAdminClosing,
  launchCharge,
  listAdminClosings,
  mayHaveWritten,
  mergePage,
  singleFlight,
  withCharge,
  withInvoice,
  type AdminCharge,
  type AdminClosing,
  type AdminInvoice,
} from "./admin-billing"
import { ADMIN_ERRORS } from "../admin/errors"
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

const invoice: AdminInvoice = { id: "i1", contentType: "application/pdf", sizeBytes: 10, revision: 1, attachedAt: "2027-07-06T12:00:00Z" }
const charge = (state: AdminCharge["state"]): AdminCharge => ({
  id: "g1",
  amountCents: 160_000,
  dueOn: "2027-07-12",
  state,
  needsAttention: false,
})
const invoiced = (...charges: AdminCharge[]): AdminClosing => ({ ...closing("c1"), invoices: [invoice], charges })

describe("attachInvoice", () => {
  it("envia o arquivo como o próprio corpo", async () => {
    let sent: RequestInit | undefined
    let url = ""
    const impl = (async (to: string, init: RequestInit) => {
      url = to
      sent = init
      return new Response(JSON.stringify(invoice), { status: 201 })
    }) as unknown as typeof fetch
    const file = new Blob(["%PDF-1.7"], { type: "application/pdf" })
    assert.deepEqual(await attachInvoice(ctx, "c1", file, impl), invoice)
    assert.equal(url, "https://api.example.com/v1/finance/admin/closings/c1/invoices")
    assert.equal(sent?.method, "POST")
    assert.equal(sent?.body, file)
    assert.equal((sent?.headers as Record<string, string>)["Content-Type"], "application/pdf")
  })

  it("traduz formato e tamanho recusados, pelo gateway ou pelo finance", async () => {
    for (const code of ["invoice_invalid_type", "content_too_large", "body_too_large"]) {
      const { impl } = gateway(400, { code })
      await assert.rejects(attachInvoice(ctx, "c1", new Blob(["x"]), impl), (err) => {
        assert.equal(chargeErrorMessage(err), ADMIN_ERRORS[code])
        return Boolean(ADMIN_ERRORS[code])
      })
    }
  })

  it("só dá por não gravado o que a API recusou", () => {
    assert.equal(mayHaveWritten(new ApiError(413, "body_too_large")), false)
    assert.equal(mayHaveWritten(new ApiError(408, "http_408")), true)
    assert.equal(mayHaveWritten(new ApiError(504, "http_504")), true)
    assert.equal(mayHaveWritten(new ApiError(0, "network_error")), true)
  })
})

describe("rereadClosing", () => {
  const connect = async () => ctx
  const page = (row: AdminClosing) => gateway(200, { closings: [row] }).impl

  it("avisa que a leitura falhou em vez de engolir o erro", async () => {
    const result = await rereadClosing(connect, "approved", "c1", gateway(503, {}).impl)
    assert.equal(result.status, "failed")
    const offline = await rereadClosing(async () => Promise.reject(new Error("sem sessão")), "approved", "c1")
    assert.equal(offline.status, "failed")
  })

  it("acha só na leitura seguinte a nota que gravou depois", async () => {
    const early = await rereadClosing(connect, "approved", "c1", page(closing("c1")))
    assert.deepEqual(early.status === "found" && early.closing.invoices, [])
    const later = await rereadClosing(connect, "approved", "c1", page(invoiced()))
    assert.deepEqual(later.status === "found" && later.closing.invoices, [invoice])
  })

  it("diz quando o Fechamento saiu do filtro", async () => {
    assert.equal((await rereadClosing(connect, "approved", "c2", page(closing("c1")))).status, "gone")
  })

  it("não relê depois de um arquivo recusado", () => {
    assert.equal(fileRefused(new ApiError(400, "invoice_invalid_type")), true)
    assert.equal(fileRefused(new ApiError(413, "body_too_large")), true)
    assert.equal(fileRefused(new ApiError(409, "closing_not_approved")), false)
    assert.equal(fileRefused(new ApiError(0, "network_error")), false)
  })
})

describe("launchCharge", () => {
  it("lança a cobrança do Fechamento sem corpo", async () => {
    const { calls, impl } = gateway(200, { ...charge("open"), closingId: "c1", revision: 1 })
    assert.equal((await launchCharge(ctx, "c1", impl)).state, "open")
    assert.equal(calls[0].call, "POST /v1/finance/admin/closings/c1/charge")
  })

  it("orienta a salvar a configuração quando o cliente do Asaas não foi confirmado", () => {
    assert.match(chargeErrorMessage(new ApiError(409, "billing_profile_pending")) ?? "", /Salve.*de novo/)
  })

  it("diz que o Fechamento segue aprovado quando o Asaas recusa a cobrança", () => {
    assert.match(chargeErrorMessage(new ApiError(502, "billing_provider_rejected")) ?? "", /segue aprovado/)
  })

  it("traduz a página de Fechamentos recusada", () => {
    assert.ok(chargeErrorMessage(new ApiError(400, "invalid_closing_page")))
  })

  it("diz que a cobrança segue aguardando quando a repetição é recusada", () => {
    assert.match(chargeErrorMessage(new ApiError(502, "billing_provider_rejected"), true) ?? "", /segue aguardando confirmação/)
  })

  it("traduz as demais recusas do lançamento", () => {
    for (const code of ["closing_not_approved", "invoice_required", "charge_cancellation_pending"]) {
      assert.ok(chargeErrorMessage(new ApiError(409, code)), code)
    }
  })

  it("conta o vencimento 5 dias depois do dia em Brasília", () => {
    assert.equal(chargeDueOn(new Date("2027-07-08T02:00:00Z")), "2027-07-12")
    assert.equal(chargeDueOn(new Date("2027-12-29T12:00:00Z")), "2028-01-03")
  })

  it("faz uma chamada só num clique duplo", async () => {
    let calls = 0
    let finish = () => {}
    const run = singleFlight(async () => {
      calls++
      await new Promise<void>((resolve) => (finish = resolve))
    })
    const first = run()
    void run()
    assert.equal(calls, 1)
    finish()
    await first
    void run()
    assert.equal(calls, 2)
  })
})

describe("chargeStep", () => {
  it("bloqueia o lançamento sem nota e diz por quê", () => {
    const step = chargeStep(closing("c1"))
    assert.equal(step?.action, "launch")
    assert.match(step?.blocked ?? "", /nota/)
  })

  it("não aceita nota de uma revisão anterior", () => {
    assert.match(chargeStep({ ...invoiced(), revision: 2 })?.blocked ?? "", /nota/)
  })

  it("libera o lançamento com a nota anexada", () => {
    assert.deepEqual(chargeStep(invoiced()), { action: "launch" })
    assert.deepEqual(chargeStep(invoiced(charge("cancelled"))), { action: "launch" })
    assert.deepEqual(chargeStep(invoiced(charge("rejected"))), { action: "launch" })
  })

  it("repete o que aguarda o Asaas, mesmo num Fechamento já pago", () => {
    assert.deepEqual(chargeStep(invoiced(charge("pending_confirmation"))), { action: "repeat" })
    assert.deepEqual(chargeStep({ ...invoiced(charge("pending_confirmation")), state: "paid" }), { action: "repeat" })
  })

  it("bloqueia enquanto o cancelamento está em curso", () => {
    assert.match(chargeStep(invoiced(charge("cancelling")))?.blocked ?? "", /ancelamento em curso/)
  })

  it("não oferece nada com cobrança ativa ou Fechamento não aprovado", () => {
    assert.equal(chargeStep(invoiced(charge("open"))), null)
    assert.equal(chargeStep(invoiced(charge("paid"))), null)
    assert.equal(chargeStep({ ...invoiced(), state: "open" }), null)
    assert.equal(chargeStep({ ...invoiced(), state: "settled_empty" }), null)
  })
})

describe("canAttachInvoice", () => {
  it("só enquanto a nota ainda pode entrar numa cobrança", () => {
    assert.equal(canAttachInvoice(closing("c1")), true)
    assert.equal(canAttachInvoice(invoiced(charge("cancelling"))), true)
    assert.equal(canAttachInvoice(invoiced(charge("cancelled"))), true)
    for (const state of ["pending_confirmation", "open", "paid"] as const) {
      assert.equal(canAttachInvoice(invoiced(charge(state))), false, state)
    }
    assert.equal(canAttachInvoice({ ...closing("c1"), state: "open" }), false)
  })
})

describe("o que a tela guarda depois de uma chamada", () => {
  it("põe a nota nova na lista", () => {
    assert.deepEqual(withInvoice(closing("c1"), invoice).invoices, [invoice])
  })

  it("acrescenta a cobrança lançada e atualiza a que já estava, sem perder a atenção", () => {
    const answer = { id: "g1", amountCents: 160_000, dueOn: "2027-07-13", state: "open" as const }
    assert.deepEqual(withCharge(closing("c1"), answer).charges, [{ ...answer, needsAttention: false }])
    const flagged = invoiced({ ...charge("pending_confirmation"), needsAttention: true })
    assert.deepEqual(withCharge(flagged, answer).charges, [{ ...answer, needsAttention: true }])
  })

  it("relê um Fechamento percorrendo as páginas da situação", async () => {
    const calls: string[] = []
    const impl = (async (url: string) => {
      const { search } = new URL(url)
      calls.push(search)
      const last = search.includes("cursor=")
      return new Response(JSON.stringify({ closings: [closing(last ? "c2" : "c1")], nextCursor: last ? null : "n" }))
    }) as unknown as typeof fetch
    assert.equal((await findAdminClosing(ctx, "approved", "c2", impl))?.id, "c2")
    assert.deepEqual(calls, ["?state=approved&limit=100", "?state=approved&cursor=n&limit=100"])
    assert.equal(await findAdminClosing(ctx, "approved", "c9", impl), undefined)
  })
})
