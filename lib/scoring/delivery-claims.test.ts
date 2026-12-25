import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { ApiError, apiFetch, type ApiContext, type HttpMethod } from "../api/client"
import {
  confirmDeliveryClaim,
  listDeliveryClaims,
  rejectDeliveryClaim,
  safeHttpsUrl,
  type DeliveryClaim,
} from "../api/delivery-claims"
import { CLAIM_FILTERS, campaignLabel, claimDay, creatorInitial, isEndedCampaign, isStaleClaim, withoutClaim } from "./delivery-claims"

const ctx: ApiContext = { baseUrl: "https://api.example.com", token: "tok", marcaId: "0f8e6a52-3c1d-4b7e-9a2f-5d6c7b8a9e01" }

function claim(overrides: Partial<DeliveryClaim> = {}): DeliveryClaim {
  return {
    id: "c1",
    creatorId: "cr1",
    creatorName: "Ana Teste",
    creatorPhotoUrl: null,
    factTypeKey: "custom_1",
    deliveryName: "Gravar depoimento",
    campaignId: "camp1",
    note: "Feito!",
    linkUrl: "https://example.com/v",
    status: "PENDING",
    claimedAt: "2026-12-01T10:00:00Z",
    decidedAt: null,
    ...overrides,
  }
}

// Answers each call with the next canned (status, body).
function gateway(...answers: [number, unknown][]) {
  const calls: { method: string; url: string }[] = []
  let index = 0
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ method: String(init.method), url })
    const [status, body] = answers[Math.min(index++, answers.length - 1)]
    return new Response(JSON.stringify(body), { status })
  }) as unknown as typeof fetch
  const request = <T,>(method: HttpMethod, path: string, payload?: unknown) => apiFetch<T>(ctx, method, path, payload, impl)
  return { calls, request }
}

const ptText = (key: string) => {
  const match = readFileSync("lib/i18n.ts", "utf8").match(new RegExp(`"${key.replace(/\./g, "\\.")}": "([^"]*)"`))
  return match?.[1] ?? ""
}

describe("delivery claims client", () => {
  it("lista as pendentes com Creator, Entrega, Campanha e data", async () => {
    const page = { items: [claim()], page: 0, size: 100, hasNext: false }
    const { calls, request } = gateway([200, page])
    const claims = await listDeliveryClaims(request, "PENDING")
    assert.equal(calls[0].method, "GET")
    assert.equal(new URL(calls[0].url).pathname, "/v1/gamification/marca/delivery-claims")
    assert.equal(new URL(calls[0].url).searchParams.get("status"), "PENDING")
    assert.deepEqual(
      claims.map((c) => [c.creatorName, c.deliveryName, c.campaignId, c.claimedAt]),
      [["Ana Teste", "Gravar depoimento", "camp1", "2026-12-01T10:00:00Z"]],
    )
  })

  it("lê todas as páginas, com limite", async () => {
    const { calls, request } = gateway(
      [200, { items: [claim({ id: "a" })], page: 0, size: 100, hasNext: true }],
      [200, { items: [claim({ id: "b" })], page: 1, size: 100, hasNext: false }],
    )
    const claims = await listDeliveryClaims(request, "CONFIRMED")
    assert.deepEqual(claims.map((c) => c.id), ["a", "b"])
    assert.equal(new URL(calls[1].url).searchParams.get("page"), "1")

    const endless = gateway([200, { items: [claim()], page: 0, size: 100, hasNext: true }])
    await listDeliveryClaims(endless.request, "PENDING")
    assert.equal(endless.calls.length, 20)
  })

  it("filtra por pendente, confirmada e recusada: um status por pedido", async () => {
    assert.deepEqual([...CLAIM_FILTERS], ["PENDING", "CONFIRMED", "REJECTED"])
    for (const status of CLAIM_FILTERS) {
      const { calls, request } = gateway([200, { items: [], page: 0, size: 100, hasNext: false }])
      await listDeliveryClaims(request, status)
      assert.equal(new URL(calls[0].url).searchParams.get("status"), status)
    }
  })

  it("confirma e recusa por POST no id da sinalização", async () => {
    const view = { id: "c 1", campaignId: null, status: "CONFIRMED", claimedAt: "2026-12-01T10:00:00Z", decidedAt: "2026-12-02T10:00:00Z" }
    const ok = gateway([200, view], [200, { ...view, status: "REJECTED" }])
    await confirmDeliveryClaim(ok.request, "c 1")
    await rejectDeliveryClaim(ok.request, "c 1")
    assert.deepEqual(
      ok.calls.map((c) => [c.method, new URL(c.url).pathname]),
      [
        ["POST", "/v1/gamification/marca/delivery-claims/c%201/confirm"],
        ["POST", "/v1/gamification/marca/delivery-claims/c%201/reject"],
      ],
    )
  })

  it("decisão já tomada por outro Membro vem como 409 e é tratada como desatualizada", async () => {
    const { request } = gateway([409, { code: "delivery_claim_already_decided", message: "x" }])
    await assert.rejects(confirmDeliveryClaim(request, "c1"), (err: unknown) => {
      assert.ok(err instanceof ApiError)
      assert.equal(err.status, 409)
      assert.equal(isStaleClaim(err.code), true)
      return true
    })
    assert.equal(isStaleClaim("delivery_claim_not_found"), true)
    assert.equal(isStaleClaim("campaign_read_only"), false)
  })
})

describe("delivery claims list rules", () => {
  it("confirmar e recusar tiram a sinalização da lista", () => {
    const list = [claim({ id: "a" }), claim({ id: "b" })]
    assert.deepEqual(withoutClaim(list, "a").map((c) => c.id), ["b"])
    assert.deepEqual(withoutClaim(list, "zzz").map((c) => c.id), ["a", "b"])
    assert.deepEqual(withoutClaim(withoutClaim(list, "a"), "b"), [])
  })

  it("nomeia a Campanha ou diz que não há", () => {
    const names = new Map([["camp1", "Verão"]])
    assert.deepEqual(campaignLabel(names, "camp1"), { kind: "named", name: "Verão" })
    // A Campaign whose name is not known is not "no Campaign".
    assert.deepEqual(campaignLabel(names, "outra"), { kind: "unknown" })
    assert.deepEqual(campaignLabel(new Map(), "camp1"), { kind: "unknown" })
    assert.deepEqual(campaignLabel(names, null), { kind: "none" })
    assert.notEqual(ptText("settings.claims.noCampaign"), ptText("settings.claims.unknownCampaign"))
    assert.match(ptText("settings.claims.unknownCampaign"), /sem nome/)
    assert.equal(creatorInitial("ana"), "A")
    assert.equal(creatorInitial(null), "?")
  })

  it("mostra o dia de Brasília, não o dia UTC", () => {
    assert.equal(claimDay("2026-12-02T01:30:00Z"), "01/12/2026")
    assert.equal(claimDay("2026-12-01T12:00:00Z"), "01/12/2026")
    assert.equal(claimDay("nope"), "")
  })

  it("o link só abre se for https", () => {
    assert.equal(safeHttpsUrl("https://example.com/a?b=1"), "https://example.com/a?b=1")
    for (const bad of ["http://example.com", "javascript:alert(1)", "data:text/html,x", "//example.com", "example.com", "", null, undefined]) {
      assert.equal(safeHttpsUrl(bad), null, String(bad))
    }
  })
})

describe("delivery claims panel", () => {
  const source = readFileSync("components/settings/delivery-claims-panel.tsx", "utf8")

  it("mostra o comentário do Creator como texto puro", () => {
    assert.doesNotMatch(source, /dangerouslySetInnerHTML|<Markdown|markdown/i)
  })

  it('abre o link só com rel="noreferrer", pelo filtro https', () => {
    assert.match(source, /safeHttpsUrl\(claim\.linkUrl\)/)
    assert.match(source, /rel="noreferrer"/)
  })

  it("pede confirmação e avisa que confirmar não tem volta", () => {
    assert.match(source, /setDeciding\(\{ claim, decision: "confirm" \}\)/)
    assert.match(source, /setDeciding\(\{ claim, decision: "reject" \}\)/)
    assert.match(ptText("settings.claims.confirmBody"), /não tem volta/)
  })

  it("sem pendências mostra estado vazio, e a decisão já tomada recarrega com aviso", () => {
    assert.match(source, /EMPTY_LABEL\[status\]/)
    assert.match(ptText("settings.claims.empty.PENDING"), /Nenhuma Entrega/)
    assert.match(source, /isStaleClaim[\s\S]*type: "warning"[\s\S]*setVersion/)
  })

  it("tem o texto nos três idiomas", () => {
    const i18n = readFileSync("lib/i18n.ts", "utf8")
    const count = i18n.split('"settings.claims.confirmBody"').length - 1
    assert.equal(count, 3)
  })

  it("avisa só quando a Campanha da Entrega já terminou", () => {
    const statuses = new Map([["a", "FINISHED"], ["b", "RUNNING"]])
    assert.equal(isEndedCampaign(statuses, "a"), true)
    assert.equal(isEndedCampaign(statuses, "b"), false)
    assert.equal(isEndedCampaign(statuses, "fora-da-lista"), false)
    assert.equal(isEndedCampaign(statuses, null), false)
  })

  it("mostra o aviso na confirmação, não na recusa, e deixa os botões sem rolagem", () => {
    const source = readFileSync("components/settings/delivery-claims-panel.tsx", "utf8")
    assert.match(source, /decision === "confirm" && isEndedCampaign\(statuses/)
    assert.match(source, /settings\.claims\.endedCampaign/)
    // The long text columns wrap so the Decisão column stays in view at 1280 px.
    assert.match(source, /whitespace-normal break-words text-sm text-zinc-900">\{claim\.deliveryName/)
    assert.doesNotMatch(source, /max-w-64/)
  })
  it("tem o aviso nos três idiomas", () => {
    const i18n = readFileSync("lib/i18n.ts", "utf8")
    assert.equal(i18n.split('"settings.claims.endedCampaign"').length - 1, 3)
  })
})
