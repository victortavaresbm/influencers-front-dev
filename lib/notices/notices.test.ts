import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { buildRequest, type HttpMethod } from "../api/client"
import { listNotices, markNoticeRead, type Notice } from "../api/platform-notices"
import { campaignHref } from "../campaigns/list"
import { isUnread, noticeView, withRead } from "./notice-view"

const CAMPAIGN_ID = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b"
const MARCA_ID = "0193a1b2-0000-7000-8000-000000000001"

function notice(over: Partial<Notice> = {}): Notice {
  return {
    id: "0193a1b2-0000-7000-8000-0000000000aa",
    template: "campaign_participation_approved",
    payload: { brand: "Loja Exemplo", marcaId: MARCA_ID, campaignId: CAMPAIGN_ID },
    createdAt: "2026-12-16T12:00:00Z",
    readAt: null,
    ...over,
  }
}

function recorder(answer: unknown) {
  const calls: { method: HttpMethod; path: string; body?: unknown }[] = []
  const request = async <T,>(method: HttpMethod, path: string, body?: unknown): Promise<T> => {
    calls.push({ method, path, body })
    return answer as T
  }
  return { calls, request }
}

describe("avisos na Plataforma", () => {
  it("Creator vê os próprios avisos, o mais novo primeiro", async () => {
    const newest = notice({ id: "b", createdAt: "2026-12-16T12:00:00Z" })
    const oldest = notice({ id: "a", createdAt: "2026-12-10T12:00:00Z" })
    const { calls, request } = recorder({ items: [newest, oldest] })

    assert.deepEqual(await listNotices(request, "creator"), [newest, oldest])
    assert.deepEqual(calls, [{ method: "GET", path: "/v1/notifications/me/notices", body: undefined }])
    // The me class never carries the active Marca.
    const { init } = buildRequest({ baseUrl: "https://api.example.com", token: "tok", marcaId: MARCA_ID }, "GET", calls[0].path)
    assert.equal("X-Marca-Id" in (init.headers as Record<string, string>), false)
  })

  it("abrir um aviso do Creator o marca como lido", async () => {
    const opened = notice({ id: "id/1" })
    const other = notice({ id: "other" })
    const { calls, request } = recorder(undefined)
    assert.equal(isUnread(opened, "creator"), true)

    await markNoticeRead(request, opened.id)
    assert.deepEqual(calls, [{ method: "POST", path: "/v1/notifications/me/notices/id%2F1/read", body: undefined }])

    const after = withRead([opened, other], opened.id, "2026-12-16T13:00:00Z")
    assert.deepEqual(after.map((item) => isUnread(item, "creator")), [false, true])
    // The first read time is kept, as on the server.
    assert.equal(withRead(after, opened.id, "2026-12-17T13:00:00Z")[0].readAt, "2026-12-16T13:00:00Z")
  })

  it("a lista espera a marcação em andamento, e uma falha não a trava", async () => {
    const order: string[] = []
    let fail: (err: Error) => void = () => {}
    const request = <T,>(method: HttpMethod): Promise<T> => {
      order.push(method)
      if (method === "POST") return new Promise<T>((_, reject) => (fail = reject))
      return Promise.resolve({ items: [] } as T)
    }
    const mark = markNoticeRead(request, "a")
    const list = listNotices(request, "creator")
    await new Promise((resolve) => setImmediate(resolve))
    assert.deepEqual(order, ["POST"])

    fail(new Error("offline"))
    await assert.rejects(mark, /offline/)
    assert.deepEqual(await list, [])
    assert.deepEqual(order, ["POST", "GET"])
  })

  it("Marca vê os avisos dela, sem estado de lido", async () => {
    const item = notice({ template: "campaign_full" })
    const { calls, request } = recorder({ items: [item] })

    assert.deepEqual(await listNotices(request, "brand"), [item])
    assert.equal(calls[0].path, "/v1/notifications/marca/notices")
    const { init } = buildRequest({ baseUrl: "https://api.example.com", token: "tok", marcaId: MARCA_ID }, "GET", calls[0].path)
    assert.equal((init.headers as Record<string, string>)["X-Marca-Id"], MARCA_ID)
    // readAt is always null on the Brand's notices: that is not "unread".
    assert.equal(isUnread(item, "brand"), false)
  })

  it("aviso de tipo desconhecido mostra texto genérico, sem quebrar", () => {
    const generic = { textKey: "notices.generic", vars: {}, detail: null, href: null }
    assert.deepEqual(noticeView(notice({ template: "from_the_future" })), generic)
    assert.deepEqual(noticeView(notice({ template: "constructor" })), generic)
    assert.deepEqual(noticeView(notice({ payload: null })), generic)
  })

  it("leva à Campanha ou ao pedido", () => {
    assert.equal(noticeView(notice()).href, `/creator/campaigns/${CAMPAIGN_ID}`)
    for (const template of ["rejected", "removed", "closed"]) {
      assert.equal(noticeView(notice({ template: `campaign_participation_${template}` })).href, "/creator/campaigns")
    }
    assert.equal(noticeView(notice({ template: "campaign_full" })).href, campaignHref(CAMPAIGN_ID))
    // Without the id the notice still reads, with no link.
    assert.equal(noticeView(notice({ template: "campaign_full", payload: { brand: "Loja Exemplo" } })).href, null)
    assert.equal(noticeView(notice({ template: "application_received" })).href, "/crm")
    assert.equal(noticeView(notice({ template: "campaign_participation_requested" })).href, "/crm")
    assert.equal(noticeView(notice({ template: "final_acceptance_pending" })).href, "/creator/applications")
  })

  it("mostra a Marca, o motivo e as datas do payload", () => {
    const view = (template: string, extra: Record<string, string> = {}) =>
      noticeView(notice({ template, payload: { brand: "Loja Exemplo", ...extra } }))

    assert.deepEqual(view("campaign_participation_closed").vars, { brand: "Loja Exemplo" })
    assert.deepEqual(view("campaign_participation_closed", { reason: "CAMPAIGN_CANCELLED" }).detail, {
      key: "notices.reason.CAMPAIGN_CANCELLED",
      vars: {},
    })
    // A reason this version does not know is left out.
    assert.equal(view("campaign_participation_closed", { reason: "toString" }).detail, null)
    assert.deepEqual(view("application_rejected", { reapplyDate: "15/01/2027" }).detail, {
      key: "notices.reapplyFrom",
      vars: { date: "15/01/2027" },
    })
    assert.deepEqual(view("final_acceptance_pending", { expiresAt: "20/12/2026 10:00" }).detail, {
      key: "notices.expiresAt",
      vars: { date: "20/12/2026 10:00" },
    })
  })

  it("o aceite avisa a Marca e dá boas-vindas ao Creator", () => {
    const accepted = noticeView(notice({ template: "final_acceptance_accepted" }))
    assert.deepEqual([accepted.textKey, accepted.href], ["notices.final_acceptance_accepted", "/crm"])
    const welcome = noticeView(notice({ template: "creator_welcome" }))
    assert.deepEqual([welcome.textKey, welcome.href], ["notices.creator_welcome", "/creator/applications"])
  })

  it("o cancelamento avisa quem não cancelou, sem motivo", () => {
    const by = (cancelledBy?: string) => noticeView(notice({ template: "onboarding_cancelled", payload: { brand: "Loja Exemplo", cancelledBy } }))
    assert.deepEqual([by("creator").textKey, by("creator").href], ["notices.onboarding_cancelled.creator", "/crm"])
    assert.deepEqual([by("brand").textKey, by("brand").href, by("brand").detail], ["notices.onboarding_cancelled.brand", "/creator/applications", null])
    assert.equal(by().textKey, "notices.generic")
    assert.equal(by("toString").textKey, "notices.generic")
  })

  it("o Creator vê a taxa anterior e a nova, ou só a nova, com link para o financeiro", () => {
    const changed = (extra: Record<string, string>) =>
      noticeView(notice({ template: "commission_rate_changed", payload: { brand: "Loja Exemplo", marcaId: MARCA_ID, ...extra } }))

    assert.deepEqual(changed({ previousRate: "10%", rate: "12%" }), {
      textKey: "notices.commission_rate_changed",
      vars: { brand: "Loja Exemplo", previousRate: "10%", rate: "12%" },
      detail: null,
      href: "/creator/financial",
    })
    const first = changed({ rate: "12,5%" })
    assert.deepEqual([first.textKey, first.vars], ["notices.commission_rate_set", { brand: "Loja Exemplo", rate: "12,5%" }])
    // Without the new rate there is nothing to say.
    assert.equal(changed({ previousRate: "10%" }).textKey, "notices.generic")
  })

  it("os avisos de Comissão da Marca levam às Comissões e à base, sem valores", () => {
    const view = (template: string) =>
      noticeView(notice({ template, payload: { brand: "Loja Exemplo", marcaId: MARCA_ID, creatorId: "c", saleId: "s" } }))

    assert.deepEqual(view("commission_affiliate_found"), {
      textKey: "notices.commission_affiliate_found",
      vars: { brand: "Loja Exemplo" },
      detail: null,
      href: "/financial?tab=commissions",
    })
    assert.deepEqual(view("commission_coupon_items_unavailable"), {
      textKey: "notices.commission_coupon_items_unavailable",
      vars: { brand: "Loja Exemplo" },
      detail: null,
      href: "/financial?tab=commission",
    })
  })
})
