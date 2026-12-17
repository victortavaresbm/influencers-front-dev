import { describe, it } from "node:test"
import assert from "node:assert/strict"
import type { HttpMethod } from "../api/client"
import { listCampaigns, type CampaignListPage } from "../api/campaigns"
import { STATUS_OPTIONS, campaignListQuery, emptyKind, rowFromApi } from "./list"

type Call = { method: HttpMethod; path: string }

function fakeRequest(answer: CampaignListPage) {
  const calls: Call[] = []
  const request = async <T,>(method: HttpMethod, path: string): Promise<T> => {
    calls.push({ method, path })
    return answer as T
  }
  return { calls, request }
}

const page: CampaignListPage = {
  items: [
    { id: "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b", name: "Black Friday", coverUrl: "https://cdn.example/c.jpg", status: "RUNNING", startDate: "2026-11-20", endDate: "2026-12-05" },
    { id: "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5c", name: "Black Week", coverUrl: null, status: "RUNNING", startDate: "2026-11-25", endDate: null },
  ],
  page: 0,
  size: 100,
  hasNext: false,
}

describe("campaign list", () => {
  it("requests q and status and renders name, cover, status and period", async () => {
    const { calls, request } = fakeRequest(page)

    const result = await listCampaigns(request, campaignListQuery({ query: " black ", status: "em_execucao" }))
    const rows = result.items.map(rowFromApi)

    assert.equal(calls[0].method, "GET")
    assert.equal(calls[0].path, "/v1/gamification/marca/campaigns?q=black&status=RUNNING&size=100")
    assert.deepEqual(rows[0], {
      id: "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b",
      name: "Black Friday",
      coverUrl: "https://cdn.example/c.jpg",
      status: "em_execucao",
      startDate: "2026-11-20",
      endDate: "2026-12-05",
      href: "/campaigns/0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b",
    })
    assert.equal(rows[1].coverUrl, undefined)
    assert.equal(rows[1].endDate, "")
    for (const row of rows) assert.ok(!("participants" in row) && !("creators" in row))
  })

  it("opens a draft in the wizard and a published Campaign in its page (front#132)", () => {
    const draft = rowFromApi({ ...page.items[0], status: "DRAFT" })
    assert.equal(draft.href, "/campaigns/create?id=0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b")
    assert.equal(rowFromApi({ ...page.items[0], status: "OPEN" }).href, "/campaigns/0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b")
  })

  it("leaves q and status out when the Member has not filtered", () => {
    assert.deepEqual(campaignListQuery({ query: "  ", status: "all" }), { size: 100 })
    assert.deepEqual(campaignListQuery({ query: "", status: "all", page: 2 }), { page: 2, size: 100 })
  })

  it("offers cancelled and archived in the status filter", () => {
    const keys = STATUS_OPTIONS.map((option) => option.key)
    assert.ok(keys.includes("cancelada"))
    assert.ok(keys.includes("arquivada"))
    assert.equal(campaignListQuery({ query: "", status: "cancelada" }).status, "CANCELLED")
    assert.equal(campaignListQuery({ query: "", status: "arquivada" }).status, "ARCHIVED")
  })

  it("shows the empty state when the API returns no items", async () => {
    const { request } = fakeRequest({ items: [], page: 0, size: 100, hasNext: false })

    const result = await listCampaigns(request, campaignListQuery({ query: "", status: "all" }))

    assert.deepEqual(result.items, [])
    assert.equal(emptyKind({ search: false, period: false, status: false }), "none-yet")
    assert.equal(emptyKind({ search: true, period: false, status: false }), "search")
    assert.equal(emptyKind({ search: false, period: false, status: true }), "status")
  })

  it("reads a status the front does not know as a draft instead of failing", () => {
    const row = rowFromApi({ ...page.items[0], status: "PAUSED" })
    assert.equal(row.status, "rascunho")
  })
})
