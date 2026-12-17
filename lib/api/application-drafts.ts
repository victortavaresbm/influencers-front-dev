// A Creator's application in progress as identity keeps it (me class, no
// Marca; the contract is api/openapi.yaml, ApplicationDraft). identity saves
// each page, picks the next one and scores the send: never the browser
// (architecture#49, rule 8). Pure, so it runs under `node --test` without Next.
import type { HttpMethod } from "./client"
import type { PublicFormContent } from "./public-application-forms"

export type ApiAnswer = string | string[]

export interface ApplicationDraft {
  id: string
  formId: string
  formVersion: number
  campaignId: string | null
  origin: "public_link" | "opportunities" | "invitation"
  currentPageId: string
  // Pages already saved, in order.
  visitedPageIds: string[]
  answers: Record<string, ApiAnswer>
  content: PublicFormContent
  // Only after saving a page.
  nextPageId?: string
}

// 200 instead of a draft: the application in the Brand is in review, or
// approved and in onboarding, and the Campaign, if any, became one more request.
export interface ApplicationInReview {
  status: "already_in_review" | "already_in_onboarding"
}

export type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>

const DRAFTS = "/v1/identity/me/application-drafts"

function draftPath(id: string) {
  return `${DRAFTS}/${encodeURIComponent(id)}`
}

// Starts the draft, or returns the one in progress in the Brand.
export function startDraft(
  request: Request,
  formId: string,
  body: { campaignId?: string; origin: ApplicationDraft["origin"] },
) {
  return request<ApplicationDraft | ApplicationInReview>(
    "POST",
    `/v1/identity/me/application-forms/${encodeURIComponent(formId)}/drafts`,
    body,
  )
}

// The page's answers by question id and the button pressed.
export function saveDraftPage(request: Request, id: string, pageId: string, answers: Record<string, ApiAnswer>, actionBlockId: string) {
  return request<ApplicationDraft>("PUT", `${draftPath(id)}/pages/${encodeURIComponent(pageId)}`, { answers, actionBlockId })
}

// Accepts that version of the Brand's application terms and sends.
export function submitDraft(request: Request, id: string, termsVersion: number) {
  return request<{ id: string; status: "submitted" }>("POST", `${draftPath(id)}/submit`, { termsVersion })
}
