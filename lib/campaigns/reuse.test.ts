import assert from "node:assert/strict"
import { test } from "node:test"
import type { WizardDraft } from "../stores/campaigns"
import { copyName, reuseInto } from "./reuse"

const source: WizardDraft = {
  name: "Black Friday", strategy: "vendas", description: "Conte a rotina", minEngagement: 1, startDate: "2026-11-20", endDate: "2026-11-30",
  coverImage: "https://img.example/a.png", campaignId: "old", version: 7, status: "concluida", inviteIds: ["a"], reservedId: "old", termsAccepted: true,
}

test("brings the content and leaves dates, cover, invites and identity behind", () => {
  assert.deepEqual(reuseInto({ reservedId: "camp_1", name: "será trocado", tactics: ["live"] }, source), {
    name: "Black Friday", strategy: "vendas", description: "Conte a rotina", minEngagement: 1, reservedId: "camp_1",
  })
})

test("a draft already saved keeps its own id and version", () => {
  const next = reuseInto({ campaignId: "mine", version: 2, status: "rascunho" }, source)
  assert.equal(next.campaignId, "mine")
  assert.equal(next.version, 2)
  assert.equal(next.status, "rascunho")
})

test("names the copy within the limit", () => {
  assert.equal(copyName(" Verão "), "Verão (cópia)")
  assert.equal(copyName(""), undefined)
  assert.ok((copyName("a".repeat(90)) ?? "").length <= 90)
})
