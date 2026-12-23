import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { researchCompany } from "./campaigns/research"
import { LEGACY_CREDITS_KEY, forgetLegacyCredits } from "./legacy-credits"

const root = join(__dirname, "..", "..")

function memoryStorage(entries: Record<string, string>) {
  const items = new Map(Object.entries(entries))
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    removeItem: (key: string) => void items.delete(key),
  }
}

describe("AI without credits", () => {
  it("runs the wizard autofill without spending credits", async () => {
    const calls: Array<{ url: string; method?: string; body?: unknown }> = []
    const company = { name: "Loja Exemplo", summary: "Moda praia" }
    const draft = { name: "Verão" }
    const fetchImpl = async (url: string, init?: RequestInit) => {
      const form = init?.body as FormData
      calls.push({ url, method: init?.method, body: { website: form.get("website"), organizationName: form.get("organizationName"), files: form.getAll("files").map((file) => (file as File).name) } })
      return new Response(JSON.stringify({ company, draft, unread: ["voz.mp3"] }), { status: 200 })
    }

    const result = await researchCompany(fetchImpl, { website: "https://loja.example", organizationName: "Loja Exemplo", files: [new File(["a"], "briefing.txt"), new File(["b"], "voz.mp3")] })

    assert.deepEqual(calls, [
      {
        url: "/api/campaigns/autofill",
        method: "POST",
        body: { website: "https://loja.example", organizationName: "Loja Exemplo", files: ["briefing.txt", "voz.mp3"] },
      },
    ])
    assert.deepEqual(result, { status: "ok", company, suggestion: draft, unread: ["voz.mp3"] })
  })

  it("reports the server error instead of a balance error", async () => {
    const fetchImpl = async () => new Response(JSON.stringify({ error: "Site fora do ar." }), { status: 502 })

    const result = await researchCompany(fetchImpl, { website: "https://loja.example", organizationName: "", files: [] })

    assert.deepEqual(result, { status: "error", message: "Site fora do ar." })
  })

  it("shows no credit balance in the header", () => {
    const header = readFileSync(join(root, "components/layout/header-utilities.tsx"), "utf8")

    assert.doesNotMatch(header, /CreditBalance|credits/i)
    assert.equal(existsSync(join(root, "components/credits/credit-balance.tsx")), false)
    assert.equal(existsSync(join(root, "lib/stores/credits.ts")), false)
  })

  it("removes the stored balances", () => {
    const storage = memoryStorage({ [LEGACY_CREDITS_KEY]: JSON.stringify({ state: { balances: { org1: 20 } } }), "wesell-preferences": "{}" })

    forgetLegacyCredits(storage)

    assert.equal(LEGACY_CREDITS_KEY, "wesell-credits")
    assert.equal(storage.getItem(LEGACY_CREDITS_KEY), null)
    assert.equal(storage.getItem("wesell-preferences"), "{}")
  })

  it("does nothing when no balance was stored", () => {
    const storage = memoryStorage({ "wesell-preferences": "{}" })

    forgetLegacyCredits(storage)

    assert.deepEqual([...storage.items.keys()], ["wesell-preferences"])
  })
})
