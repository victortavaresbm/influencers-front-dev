import assert from "node:assert/strict"
import { test } from "node:test"
import { applyCep, isCep, lookupCep } from "./cep"

const PAULISTA = { street: "Avenida Paulista", district: "Bela Vista", city: "São Paulo", state: "SP" }
const VIACEP = { logradouro: "Avenida Paulista", bairro: "Bela Vista", localidade: "São Paulo", uf: "SP" }
const BRASILAPI = { street: "Avenida Paulista", neighborhood: "Bela Vista", city: "São Paulo", state: "SP" }

function fakeFetch(answers: { viacep?: unknown; brasilapi?: unknown }) {
  const calls: string[] = []
  const impl = (async (url: string) => {
    calls.push(url)
    const body = url.includes("viacep") ? answers.viacep : answers.brasilapi
    return body === undefined ? new Response("down", { status: 503 }) : Response.json(body)
  }) as unknown as typeof fetch
  return { impl, calls }
}

test("accepts the CEP with or without the dash", () => {
  assert.equal(isCep("01310-100"), true)
  assert.equal(isCep("01310100"), true)
  assert.equal(isCep("0131010"), false)
})

test("brings the address from ViaCEP, asking only it", async () => {
  const { impl, calls } = fakeFetch({ viacep: VIACEP, brasilapi: BRASILAPI })
  assert.deepEqual(await lookupCep("01310-100", impl), { found: true, place: PAULISTA })
  assert.deepEqual(calls, ["https://viacep.com.br/ws/01310100/json/"])
})

test("uses BrasilAPI while ViaCEP is down", async () => {
  assert.deepEqual(await lookupCep("01310100", fakeFetch({ brasilapi: BRASILAPI }).impl), { found: true, place: PAULISTA })
})

test("a CEP ViaCEP does not know is not asked to BrasilAPI", async () => {
  const { impl, calls } = fakeFetch({ viacep: { erro: "true" }, brasilapi: BRASILAPI })
  assert.deepEqual(await lookupCep("99999999", impl), { found: false })
  assert.equal(calls.length, 1)
})

test("an incomplete CEP asks nobody", async () => {
  const { impl, calls } = fakeFetch({ viacep: VIACEP })
  assert.deepEqual(await lookupCep("0131", impl), { found: false })
  assert.equal(calls.length, 0)
})

test("fails when neither answers", async () => {
  await assert.rejects(lookupCep("01310100", fakeFetch({}).impl))
})

test("fills the address and keeps number and complement", () => {
  const typed = { postalCode: "01310100", street: "", number: "10", complement: "ap 1", district: "", city: "", state: "" }
  assert.deepEqual(applyCep(typed, PAULISTA, null), { ...typed, ...PAULISTA })
})

test("a town with a single CEP keeps the typed street but not the one of the previous CEP", () => {
  const town = { street: "", district: "", city: "Sombrio", state: "SC" }
  assert.equal(applyCep({ ...PAULISTA, street: "Rua digitada" }, town, null).street, "Rua digitada")
  assert.deepEqual(applyCep(PAULISTA, town, PAULISTA), town)
})
