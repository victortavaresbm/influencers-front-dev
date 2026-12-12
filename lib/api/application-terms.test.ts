import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { ApiError, type HttpMethod } from "./client"
import { getApplicationTerms, publishApplicationTerms } from "./application-terms"

type Call = { method: HttpMethod; path: string; body?: unknown }

function fakeRequest(answers: Array<unknown | ApiError>) {
  const calls: Call[] = []
  const request = async <T,>(method: HttpMethod, path: string, body?: unknown): Promise<T> => {
    calls.push({ method, path, body })
    const answer = answers.shift()
    if (answer instanceof ApiError) throw answer
    return answer as T
  }
  return { calls, request }
}

describe("termos de candidatura da Marca (front#64)", () => {
  it("termos de candidatura publicam nova versão", async () => {
    const { calls, request } = fakeRequest([
      { version: 2, body: "Termos antigos.", publishedAt: "2026-12-10T12:00:00Z" },
      { version: 3, body: "Termos novos.", publishedAt: "2026-12-12T12:00:00Z" },
    ])

    const current = await getApplicationTerms(request)
    const published = await publishApplicationTerms(request, "Termos novos.")

    assert.deepEqual(calls, [
      { method: "GET", path: "/v1/identity/marca/application-terms", body: undefined },
      { method: "POST", path: "/v1/identity/marca/application-terms", body: { body: "Termos novos." } },
    ])
    assert.equal(current?.version, 2)
    assert.equal(published.version, 3)
  })

  it("Marca que nunca publicou termos lê null", async () => {
    const { request } = fakeRequest([new ApiError(404, "application_terms_not_published")])

    assert.equal(await getApplicationTerms(request), null)
  })

  it("outros erros sobem", async () => {
    const { request } = fakeRequest([new ApiError(403, "member_required")])

    await assert.rejects(getApplicationTerms(request), (err: unknown) => err instanceof ApiError && err.code === "member_required")
  })
})
