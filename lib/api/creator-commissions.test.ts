import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"
import { ApiError, type HttpMethod } from "./client"
import {
  brandOptions,
  commissionsNotice,
  commissionSituation,
  createCommissionsReader,
  listCreatorCommissions,
  CREATOR_COMMISSIONS,
  NO_COMMISSIONS,
  type CommissionsState,
  type CreatorCommission,
  showsNormalRate,
} from "./creator-commissions"

const MARCA = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b"
const OTHER = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5c"
const CAMPAIGN = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5d"

const commission = (over: Partial<CreatorCommission> = {}): CreatorCommission => ({
  commissionId: "c1",
  marcaId: MARCA,
  saleId: "s1",
  orderId: "1001",
  paidAt: "2027-06-10T12:00:00Z",
  status: "pending",
  rate: "10",
  amountCents: 3500,
  parts: [
    { baseCents: 10000, rate: "15", fixedCents: 0, amountCents: 1500 },
    { campaignId: CAMPAIGN, baseCents: 10000, rate: "20", fixedCents: 0, amountCents: 2000 },
  ],
  ...over,
})

// Each commissions call stays open until the test answers it.
function server({ failNames = false } = {}) {
  const calls: { path: string; answer: (body: unknown) => void; fail: () => void }[] = []
  const request = <T>(_method: HttpMethod, path: string) => {
    if (!path.startsWith(CREATOR_COMMISSIONS)) {
      if (failNames) return Promise.reject<T>(new Error("down"))
      return Promise.resolve(
        (path.includes("participations")
          ? { items: [{ campaignId: CAMPAIGN, campaignName: "Black Friday", status: "PARTICIPATING" }] }
          : { entries: [{ brandId: MARCA.toUpperCase(), name: "Loja Um" }] }) as T,
      )
    }
    return new Promise<T>((resolve, reject) => {
      calls.push({ path, answer: (body) => resolve(body as T), fail: () => reject(new ApiError(502, "upstream_unavailable")) })
    })
  }
  const states: CommissionsState[] = []
  const reader = createCommissionsReader(request, (state) => states.push(state))
  return { calls, reader, request, state: () => states[states.length - 1] }
}

const settle = () => new Promise((resolve) => setImmediate(resolve))
const ids = (state: CommissionsState) => state.page?.commissions.map((item) => item.commissionId)

async function firstPage(nextCursor: string | null = "p2") {
  const api = server()
  api.reader.start()
  api.calls[0].answer({ commissions: [commission()], nextCursor })
  await settle()
  return api
}

describe("listCreatorCommissions", () => {
  it("reads the me route, filtering by Marca and cursor", async () => {
    const api = server()
    void listCreatorCommissions(api.request)
    void listCreatorCommissions(api.request, { marcaId: MARCA, cursor: "a+b=" })
    assert.equal(CREATOR_COMMISSIONS, "/v1/finance/me/creator/commissions")
    assert.deepEqual(
      api.calls.map((call) => call.path),
      [CREATOR_COMMISSIONS, `${CREATOR_COMMISSIONS}?marcaId=${MARCA}&cursor=a%2Bb%3D`],
    )
  })

  it("leaves a Comissão in calculation without a value, never zero", async () => {
    const api = server()
    const reading = listCreatorCommissions(api.request)
    api.calls[0].answer({ commissions: [commission({ status: "calculating", amountCents: undefined, parts: [] })] })
    const page = await reading
    assert.equal(page.commissions[0].amountCents, undefined)
    assert.equal(page.nextCursor, null)
  })
})

describe("showsNormalRate", () => {
  const part = { baseCents: 10_000, rate: "30", fixedCents: 0, amountCents: 3_000 }

  it("leaves the normal rate out once a Campanha paid", () => {
    assert.equal(showsNormalRate({ status: "pending", parts: [{ ...part, campaignId: "c1" }] }), false)
    assert.equal(showsNormalRate({ status: "pending", parts: [part, { ...part, campaignId: "c1" }] }), false)
  })

  it("leaves it out of a sale reversed in full, which comes without parts", () => {
    assert.equal(showsNormalRate({ status: "reversed", parts: [] }), false)
  })

  it("keeps it outside a Campanha and without detail", () => {
    assert.equal(showsNormalRate({ status: "pending", parts: [part] }), true)
    assert.equal(showsNormalRate({ status: "pending", parts: [] }), true)
  })
})

describe("commissionSituation", () => {
  it("gives each status its own badge and explanation", () => {
    const all = ["calculating", "pending", "due", "reversed", "other"].map((status) => commissionSituation(status))
    assert.deepEqual(all[0], { labelKey: "commissions.calculating", helpKey: "commissions.calculatingHelp", tone: "calculating" })
    assert.deepEqual(all.map((item) => item.tone), ["calculating", "pending", "due", "reversed", "unknown"])
    assert.equal(new Set(all.map((item) => item.helpKey)).size, 5)
  })
})

describe("createCommissionsReader", () => {
  it("reads the first page with the Marca and Campanha names", async () => {
    const { state } = await firstPage()
    assert.deepEqual(ids(state()), ["c1"])
    assert.equal(state().names.get(MARCA), "Loja Um")
    assert.equal(state().campaigns.get(CAMPAIGN), "Black Friday")
  })

  it("shows the Comissões when the names cannot be read", async () => {
    const api = server({ failNames: true })
    api.reader.start()
    api.calls[0].answer({ commissions: [commission()] })
    await settle()
    assert.deepEqual(ids(api.state()), ["c1"])
    assert.equal(api.state().error, null)
  })

  it("asks the server for one Marca only, dropping the late unfiltered answer", async () => {
    const api = server()
    api.reader.start()
    api.reader.filter(OTHER)
    assert.equal(api.calls[1].path, `${CREATOR_COMMISSIONS}?marcaId=${OTHER}`)
    api.calls[1].answer({ commissions: [commission({ commissionId: "c2", marcaId: OTHER })] })
    api.calls[0].answer({ commissions: [commission()] })
    await settle()
    assert.deepEqual(ids(api.state()), ["c2"])
    assert.equal(api.state().marcaId, OTHER)
  })

  it("appends the next page of the same Marca once", async () => {
    const api = server()
    api.reader.start()
    api.reader.filter(MARCA)
    api.calls[1].answer({ commissions: [commission()], nextCursor: "p2" })
    await settle()
    api.reader.loadMore()
    api.reader.loadMore()
    assert.equal(api.calls.length, 3)
    assert.equal(api.calls[2].path, `${CREATOR_COMMISSIONS}?marcaId=${MARCA}&cursor=p2`)
    api.calls[2].answer({ commissions: [commission(), commission({ commissionId: "c0" })] })
    await settle()
    assert.deepEqual(ids(api.state()), ["c1", "c0"])
    assert.equal(api.state().busy, false)
  })

  it("keeps the list when the next page fails, and retries it", async () => {
    const api = await firstPage()
    api.reader.loadMore()
    api.calls[1].fail()
    await settle()
    assert.deepEqual(ids(api.state()), ["c1"])
    assert.ok(api.state().error)
    assert.equal(commissionsNotice(true, api.state()), null)
    api.reader.retry()
    assert.equal(api.calls[2].path, `${CREATOR_COMMISSIONS}?cursor=p2`)
    assert.equal(api.state().error, null)
  })

  it("reads again, with the same Marca, after a failed first page", async () => {
    const api = server()
    api.reader.start()
    api.reader.filter(MARCA)
    api.calls[1].fail()
    await settle()
    api.reader.retry()
    assert.equal(api.calls[2].path, `${CREATOR_COMMISSIONS}?marcaId=${MARCA}`)
  })

  it("says nothing more once stopped", async () => {
    const api = server()
    api.reader.start()
    await settle()
    const before = api.state()
    api.reader.stop()
    api.calls[0].answer({ commissions: [commission()] })
    await settle()
    assert.equal(api.state(), before)
  })
})

describe("brandOptions", () => {
  it("offers the Creator's Marcas and those of the Comissões, without repeating", async () => {
    const api = server()
    api.reader.start()
    api.calls[0].answer({ commissions: [commission(), commission({ commissionId: "c2", marcaId: OTHER })] })
    await settle()
    assert.deepEqual(brandOptions(api.state()), [
      { id: MARCA, label: "Loja Um" },
      { id: OTHER, label: "Marca 3f4a5c" },
    ])
    api.reader.filter(MARCA)
    assert.equal(brandOptions(api.state()).length, 2)
  })
})

describe("commissionsNotice", () => {
  const state = (over: Partial<CommissionsState> = {}) => ({ ...NO_COMMISSIONS, ...over })

  it("has its own text for an empty list, with or without a Marca filter", () => {
    const page = { commissions: [], nextCursor: null }
    assert.equal(commissionsNotice(false, state()), "sign_in")
    assert.equal(commissionsNotice(true, state()), "loading")
    assert.equal(commissionsNotice(true, state({ error: new Error("x") })), "failed")
    assert.equal(commissionsNotice(true, state({ page })), "empty")
    assert.equal(commissionsNotice(true, state({ page, marcaId: MARCA })), "empty_brand")
    assert.equal(commissionsNotice(true, state({ page: { commissions: [], nextCursor: "p2" } })), null)
  })
})

describe("the Creator's financial texts", () => {
  it("never speak of withdrawal: there is none", () => {
    const texts = readFileSync("lib/i18n.ts", "utf8")
      .split("\n")
      .filter((line) => /^\s*"(creatorFinancial|commissions|payables)\./.test(line))
    assert.ok(texts.length > 100)
    assert.deepEqual(texts.filter((line) => /saque|sacar|withdraw|retiro|retirar/i.test(line)), [])
  })
})
