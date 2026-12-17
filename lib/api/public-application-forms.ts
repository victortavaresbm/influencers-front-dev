// The public page of an application form as identity serves it to anyone,
// signed in or not (internal/applicationform/public_handler.go; the contract
// is api/openapi.yaml, PublicApplicationForm). Never weights, ideal answers
// nor flow rules. Pure, so it runs under `node --test` without Next.
import { publicFetch } from "./client"

// null when the page takes applications. closed wins over brand_suspended;
// campaign_pending comes alone, with no form. campaign_unavailable (a Private
// or Secret Campaign) wins over both; the form's own link may still take one.
export type PublicNotice = "brand_suspended" | "closed" | "campaign_pending" | "campaign_unavailable" | null

export interface PublicFormContent {
  pages: { id: string; name: string; kind: string; final: boolean; blocks: ({ id: string; type: string } & Record<string, unknown>)[] }[]
  questions: { id: string; type: string; title: string; help?: string; required: boolean; options?: string[] }[]
  theme: Record<string, unknown>
  flow: { entryPageId: string }
}

export interface PublicApplicationForm {
  // Absent with campaign_pending.
  formId?: string
  version?: number
  notice: PublicNotice
  content?: PublicFormContent
  // The Brand's current application terms; null while never published.
  terms: { version: number; body: string; publishedAt: string } | null
}

// The form's public link, or the form a Campaign uses.
export type PublicFormRef = { formId: string } | { campaignId: string }

const PUBLIC = "/v1/identity/public"
const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign"]

export function publicFormPath(ref: PublicFormRef, search: string) {
  const path =
    "formId" in ref
      ? `${PUBLIC}/application-forms/${encodeURIComponent(ref.formId)}`
      : `${PUBLIC}/campaigns/${encodeURIComponent(ref.campaignId)}/application-form`
  // identity counts the visit with the page's UTM parameters, nothing else.
  const page = new URLSearchParams(search)
  const utm = new URLSearchParams()
  for (const key of UTM_KEYS) {
    const value = page.get(key)
    if (value) utm.set(key, value)
  }
  const query = utm.toString()
  return query ? `${path}?${query}` : path
}

// 404 application_form_not_found: no such form, never published, or a Brand lead's.
export function loadPublicForm(baseUrl: string, ref: PublicFormRef, search: string, fetchImpl?: typeof fetch) {
  return publicFetch<PublicApplicationForm>(baseUrl, publicFormPath(ref, search), fetchImpl)
}
