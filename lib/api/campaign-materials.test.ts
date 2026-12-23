import assert from "node:assert/strict"
import { test } from "node:test"
import type { HttpMethod } from "./client"
import { deleteMaterial, listMaterials, materialError, uploadMaterial } from "./campaign-materials"

function recorder(answer: unknown) {
  const calls: { method: HttpMethod; path: string; body?: unknown }[] = []
  return {
    calls,
    request: async <T,>(method: HttpMethod, path: string, body?: unknown): Promise<T> => {
      calls.push({ method, path, body })
      return answer as T
    },
  }
}

test("uploads the bytes typed by the name, with the name in the query", async () => {
  const { calls, request } = recorder({ id: "m1" })
  await uploadMaterial(request, "c1", new File(["a"], "Guia da marca & logo.PDF", { type: "" }))
  assert.equal(calls[0].method, "POST")
  assert.equal(calls[0].path, "/v1/gamification/marca/campaigns/c1/materials?fileName=Guia%20da%20marca%20%26%20logo.PDF")
  assert.equal((calls[0].body as Blob).type, "application/pdf")
})

test("lists and deletes", async () => {
  assert.deepEqual(await listMaterials(recorder(null).request, "c1"), [])
  const { calls, request } = recorder(undefined)
  await deleteMaterial(request, "c1", "m1")
  assert.equal(calls[0].path, "/v1/gamification/marca/campaigns/c1/materials/m1")
})

test("refuses video, unknown, empty and large files before sending", () => {
  assert.match(materialError({ name: "vsl.mp4", size: 1 }) ?? "", /Vídeo/)
  assert.match(materialError({ name: "semextensao", size: 1 }) ?? "", /não aceito/)
  assert.match(materialError({ name: "a.pdf", size: 0 }) ?? "", /vazio/)
  assert.match(materialError({ name: "a.pdf", size: 11 * 1024 * 1024 }) ?? "", /10 MB/)
  assert.equal(materialError({ name: "logo.png", size: 10 }), null)
})
