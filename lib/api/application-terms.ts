// The Brand's application terms as identity keeps them: each publication is a
// new version that never changes (api/openapi.yaml, /marca/application-terms).
// Pure, so it runs under `node --test` without Next.
import { ApiError, type HttpMethod } from "./client"

export interface ApplicationTermsVersion {
  version: number
  body: string
  publishedAt: string
}

export const MARCA_TERMS = "/v1/identity/marca/application-terms"

type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>

// null while the Brand never published its terms.
export async function getApplicationTerms(request: Request) {
  try {
    return await request<ApplicationTermsVersion>("GET", MARCA_TERMS)
  } catch (err) {
    if (err instanceof ApiError && err.code === "application_terms_not_published") return null
    throw err
  }
}

// 422 application_terms_invalid for a blank text or one above 20000 characters.
export function publishApplicationTerms(request: Request, body: string) {
  return request<ApplicationTermsVersion>("POST", MARCA_TERMS, { body })
}
