import assert from "node:assert/strict"
import { test } from "node:test"
import type { LocationPlace } from "../discovery/locations"
import { brazilPlaces, searchPlaces, worldPlaces } from "./search-places"

const city = (name: string, uf: string): LocationPlace => ({ id: `${name}-${uf}`, kind: "city", name, uf, token: "", label: `${name}, ${uf}` })
const state = (name: string, uf: string): LocationPlace => ({ id: uf, kind: "state", name, uf, token: "", label: name })

const brazil = brazilPlaces(
  [state("São Paulo", "SP"), city("São Bento", "MA"), city("São Paulo", "SP"), city("São Paulo do Potengi", "RN"), city("Santa Bárbara d'Oeste", "SP")],
  ["São Paulo|SP"],
)
const world = worldPlaces(["Lisbon||PT", "São Paulo de Fora||PT", "London|England|GB", "London|Ontario|CA"], (code) => ({ PT: "Portugal", GB: "Reino Unido", CA: "Canadá" })[code] ?? code)
const labels = (query: string) => searchPlaces([brazil, world], query).map((place) => `${place.kind}:${place.label}`)

test("finds São Paulo while it is typed, with or without accents", () => {
  for (const query of ["são paulo", "Sao Paulo", "SÃO PAULO", "São Paulo ", "São Paulo, SP", "São Paulo, Brasil"]) {
    assert.deepEqual(labels(query).slice(0, 2), ["state:São Paulo", "city:São Paulo, SP"], query)
  }
  assert.equal(labels("são")[1], "city:São Paulo, SP")
})

test("the UF finds the state", () => {
  assert.equal(labels("sp")[0], "state:São Paulo")
})

test("finds cities abroad by the Portuguese and the original name, biggest first", () => {
  assert.deepEqual(labels("lisboa"), ["city:Lisboa, Portugal"])
  assert.deepEqual(labels("lisbon"), ["city:Lisboa, Portugal"])
  assert.deepEqual(labels("london"), ["city:Londres, England, Reino Unido", "city:London, Ontario, Canadá"])
})

test("ignores apostrophes and too short searches", () => {
  assert.deepEqual(labels("santa barbara d oeste"), ["city:Santa Bárbara d'Oeste, SP"])
  assert.deepEqual(labels("s"), [])
})
