import { describe, it } from "node:test"
import assert from "node:assert/strict"
import type { ApiContext } from "./client"
import {
  CREATOR_LEGAL_DATA,
  CREATOR_METRICS,
  CREATOR_PROFILE,
  CREATOR_PROFILE_PHOTO,
  REGISTRATION_PERSONAL,
  formatCpf,
  loadCreatorMetrics,
  metricTiles,
  profileMissing,
  recordPersonal,
  saveCreatorLegalData,
  saveCreatorProfile,
  toLegalDataInput,
  toProfileForm,
  toProfileInput,
  toggleInterest,
  uploadCreatorPhoto,
  type CreatorAddress,
  type CreatorLegalData,
  type CreatorMetrics,
} from "./creator-profile"

const ctx: ApiContext = { baseUrl: "https://api.example.com", token: "tok", marcaId: "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b" }

function respond(status: number, body?: unknown) {
  const calls: { url: string; init: RequestInit }[] = []
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    return new Response(body === undefined ? null : JSON.stringify(body), { status })
  }) as unknown as typeof fetch
  return { calls, impl }
}

const address: CreatorAddress = {
  postalCode: "90010000",
  street: "Rua dos Andradas",
  number: "100",
  complement: null,
  district: "Centro",
  city: "Porto Alegre",
  state: "RS",
  country: "BR",
}
const legal: CreatorLegalData = { cpf: "52998224725", address, cnpj: null, noCnpj: true }

const count = (value: number, estimated = false) => ({ value, estimated })
const metrics: CreatorMetrics = {
  instagram: {
    username: "ana.fit",
    followers: count(12000),
    reach: count(30000, true),
    accountsEngaged: count(900, true),
    interactions: count(1500),
    views: count(45000),
    windowDays: 28,
    audience: { byAge: [], byGender: [], byCountry: [], byCity: [] },
    fetchedAt: "2026-12-07T12:00:00Z",
  },
}

describe("creator profile", () => {
  it("requires creator name and main niche", () => {
    const empty = toProfileForm(null, null)
    assert.deepEqual(profileMissing(empty), ["creatorName", "mainNiche"])
    assert.deepEqual(profileMissing({ ...empty, creatorName: "  ", mainNiche: "fitness" }), ["creatorName"])
    assert.deepEqual(profileMissing({ ...empty, creatorName: "Ana Fit", mainNiche: "fitness" }), [])
  })

  it("caps interests at 3", () => {
    let interests = toggleInterest([], "beauty")
    interests = toggleInterest(interests, "food")
    interests = toggleInterest(interests, "travel")
    assert.deepEqual(toggleInterest(interests, "music"), ["beauty", "food", "travel"])
    assert.deepEqual(toggleInterest(interests, "food"), ["beauty", "travel"])
  })

  it("prefills city, state and country from the registration address", () => {
    const form = toProfileForm({ valid: false, interests: [], formats: [] }, address)
    assert.equal(form.city, "Porto Alegre")
    assert.equal(form.state, "RS")
    assert.equal(form.country, "BR")
    const own = toProfileForm({ valid: true, interests: [], formats: [], city: "Canoas" }, address)
    assert.equal(own.city, "Canoas")
  })

  it("saves the profile with blanks omitted", async () => {
    const { calls, impl } = respond(200, { valid: true, interests: [], formats: [] })
    const form = { ...toProfileForm(null, address), creatorName: " Ana Fit ", mainNiche: "fitness" as const }
    await saveCreatorProfile(ctx, toProfileInput(form), impl)
    assert.equal(calls[0].url, `https://api.example.com${CREATOR_PROFILE}`)
    assert.equal(calls[0].init.method, "PUT")
    assert.equal((calls[0].init.headers as Record<string, string>)["X-Marca-Id"], undefined)
    const body = JSON.parse(String(calls[0].init.body))
    assert.equal(body.creatorName, "Ana Fit")
    assert.equal("bio" in body, false)
    assert.equal(body.city, "Porto Alegre")
  })

  it("shows own metrics and marks estimates", async () => {
    const { calls, impl } = respond(200, metrics)
    const loaded = await loadCreatorMetrics(ctx, impl)
    assert.equal(calls[0].url, `https://api.example.com${CREATOR_METRICS}`)
    const tiles = metricTiles(loaded!)
    assert.deepEqual(tiles.find((t) => t.key === "reach"), { key: "reach", value: 30000, estimated: true })
    assert.equal(tiles.find((t) => t.key === "followers")?.estimated, false)
  })

  it("treats no connected account as no metrics", async () => {
    const { impl } = respond(404, { code: "creator_social_account_not_connected" })
    assert.equal(await loadCreatorMetrics(ctx, impl), null)
  })

  it("saves address, phone and CNPJ changes", async () => {
    const finance = respond(204)
    const moved = { ...address, street: "Av. Ipiranga", complement: " apto 2 " }
    await saveCreatorLegalData(ctx, toLegalDataInput(legal, moved, "11.222.333/0001-81"), finance.impl)
    assert.equal(finance.calls[0].url, `https://api.example.com${CREATOR_LEGAL_DATA}`)
    assert.deepEqual(JSON.parse(String(finance.calls[0].init.body)), {
      cpf: "52998224725",
      address: { ...moved, complement: "apto 2" },
      cnpj: "11.222.333/0001-81",
    })
    assert.deepEqual(toLegalDataInput(legal, address, " ").noCnpj, true)

    const identity = respond(200, { creatorId: "c-1", status: "active", pendingSteps: [] })
    await recordPersonal(ctx, { fullName: "Ana Souza", phone: "+5551999990000", whatsapp: true }, identity.impl)
    assert.equal(identity.calls[0].url, `https://api.example.com${REGISTRATION_PERSONAL}`)
    assert.equal(JSON.parse(String(identity.calls[0].init.body)).phone, "+5551999990000")
  })

  it("renders the CPF read only", () => {
    assert.equal(formatCpf("52998224725"), "529.982.247-25")
    // The edit always sends back the stored CPF, never a typed one.
    assert.equal(toLegalDataInput(legal, address, "").cpf, "52998224725")
  })

  it("uploads the photo as the request body", async () => {
    const { calls, impl } = respond(200, { valid: true, interests: [], formats: [], photoUrl: "https://cdn/p.jpg" })
    const photo = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: "image/jpeg" })
    const profile = await uploadCreatorPhoto(ctx, photo, impl)
    assert.equal(calls[0].url, `https://api.example.com${CREATOR_PROFILE_PHOTO}`)
    assert.equal(calls[0].init.body, photo)
    assert.equal((calls[0].init.headers as Record<string, string>)["Content-Type"], "image/jpeg")
    assert.equal(profile.photoUrl, "https://cdn/p.jpg")
  })
})
