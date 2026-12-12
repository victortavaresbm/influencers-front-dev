import { describe, it } from "node:test"
import assert from "node:assert/strict"
import type { HttpMethod } from "../api/client"
import { getApplicationFormPerformance, type ApplicationFormPerformance } from "../api/application-forms"
import { completionText, presentPerformance } from "./form-performance"

const FORM = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b"
const PAGES = [
  { id: "p1", name: "Boas-vindas" },
  { id: "p2", name: "Perfil" },
  { id: "p3", name: "Obrigado" },
]

type Call = { method: HttpMethod; path: string; body?: unknown }

function fakeRequest(answer: unknown) {
  const calls: Call[] = []
  const request = async <T,>(method: HttpMethod, path: string, body?: unknown): Promise<T> => {
    calls.push({ method, path, body })
    return answer as T
  }
  return { calls, request }
}

function performance(over: Partial<ApplicationFormPerformance> = {}): ApplicationFormPerformance {
  return {
    from: "2026-12-01",
    to: "2026-12-03",
    visits: 30,
    started: 10,
    submitted: 4,
    completionRate: 0.4,
    avgSecondsToSubmit: 95,
    devices: { mobile: 20, tablet: 1, desktop: 9 },
    sources: { link: 25, campaign: 5 },
    utms: [
      { source: "instagram", medium: "bio", campaign: "verao", visits: 12 },
      { source: "", medium: "", campaign: "", visits: 18 },
    ],
    funnel: [
      { pageId: "p1", drafts: 10 },
      { pageId: "p2", drafts: 6 },
    ],
    timeline: [
      { day: "2026-12-01", visits: 10, started: 4, submitted: 1 },
      { day: "2026-12-02", visits: 0, started: 0, submitted: 0 },
      { day: "2026-12-03", visits: 20, started: 6, submitted: 3 },
    ],
    ...over,
  }
}

describe("desempenho do formulário", () => {
  it("gráficos usam GET …/performance", async () => {
    const { calls, request } = fakeRequest(performance())
    const view = presentPerformance(await getApplicationFormPerformance(request, FORM), PAGES, "Sem UTM")

    assert.deepEqual(calls, [
      { method: "GET", path: `/v1/identity/marca/application-forms/${FORM}/performance`, body: undefined },
    ])
    assert.deepEqual(view.metrics, { visitors: "30", started: "10", submitted: "4", completion: "40%" })
    assert.equal(view.avgMs, 95_000)
    // The funnel follows the form's pages; a page nobody saved counts 0.
    assert.deepEqual(view.funnel, [
      { pageId: "p1", label: "Boas-vindas", count: 10 },
      { pageId: "p2", label: "Perfil", count: 6 },
      { pageId: "p3", label: "Obrigado", count: 0 },
    ])
    assert.deepEqual(view.devices, [
      { device: "mobile", count: 20 },
      { device: "tablet", count: 1 },
      { device: "desktop", count: 9 },
    ])
    assert.deepEqual(view.sources, [
      { source: "link", count: 25 },
      { source: "campaign", count: 5 },
    ])
    assert.deepEqual(view.utms, [
      { label: "instagram · bio · verao", count: 12 },
      { label: "Sem UTM", count: 18 },
    ])
    assert.deepEqual(view.timeline[2], { date: "2026-12-03", visitors: 20, responses: 6, leads: 3 })
  })

  it("o período vai na query", async () => {
    const { calls, request } = fakeRequest(performance())
    await getApplicationFormPerformance(request, FORM, { from: "2026-11-01", to: "2026-11-30" })
    assert.equal(calls[0].path, `/v1/identity/marca/application-forms/${FORM}/performance?from=2026-11-01&to=2026-11-30`)
  })

  it("taxa de conclusão aparece no card do formulário", async () => {
    const { request } = fakeRequest(performance({ started: 10, submitted: 4, completionRate: 0.4 }))
    assert.equal(completionText(await getApplicationFormPerformance(request, FORM)), "40%")
  })

  it("visitas anônimas não mostram pessoas", () => {
    // Even if identity sent more than counts, the screen keeps counts only.
    const leaked = {
      ...performance(),
      creatorId: "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a71",
      utms: [{ source: "instagram", medium: "bio", campaign: "verao", visits: 3, email: "creator@example.com" }],
    } as unknown as ApplicationFormPerformance
    const text = JSON.stringify(presentPerformance(leaked, PAGES, "Sem UTM"))
    assert.ok(!text.includes("0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a71"))
    assert.ok(!text.includes("creator@example.com"))
  })

  it("sem dados os números são — e o layout fica", () => {
    const view = presentPerformance(null, PAGES, "Sem UTM")
    assert.deepEqual(view.metrics, { visitors: "—", started: "—", submitted: "—", completion: "—" })
    assert.equal(view.avgMs, null)
    assert.deepEqual(view.funnel.map((step) => step.count), [0, 0, 0])
    assert.deepEqual(view.timeline, [])
    assert.equal(completionText(null), "—")
  })

  it("período sem rascunho mostra 0, mas a taxa fica —", () => {
    const view = presentPerformance(
      performance({ visits: 0, started: 0, submitted: 0, completionRate: 0, avgSecondsToSubmit: null }),
      PAGES,
      "Sem UTM",
    )
    assert.deepEqual(view.metrics, { visitors: "0", started: "0", submitted: "0", completion: "—" })
    assert.equal(view.avgMs, null)
  })
})
