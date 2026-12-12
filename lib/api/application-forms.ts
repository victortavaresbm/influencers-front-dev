// The Brand's application forms as identity answers them (identity
// internal/applicationform/form_handler.go and content.go; the contract is
// api/openapi.yaml). Pure, so it runs under `node --test` without Next.
import type { HttpMethod } from "./client"

// A block keeps the fields of its type; identity checks its type, its action
// (a page or an https link, never "none") and that every link is https.
export type ApiFormBlock = { id: string; type: string; action?: unknown } & Record<string, unknown>
type Condition = { kind: string; min?: number; questionId?: string; value?: string }

export interface ApiFormContent {
  pages: { id: string; name: string; kind: string; final: boolean; blocks: ApiFormBlock[] }[]
  questions: { id: string; type: string; title: string; help?: string; required: boolean; options?: string[]; match: { weight: number; ideal?: string[] } }[]
  theme: Record<string, unknown>
  flow: { entryPageId: string; fallbackPageId?: string; rules: { id: string; condition: Condition; pageId: string }[] }
}

export interface ApplicationFormView {
  id: string
  name: string
  // draft, published or archived.
  status: string
  isDefault: boolean
  // The next save sends it: a stale one answers 409 application_form_version_conflict.
  version: number
  currentVersion: number | null
  // Absent in the list.
  content?: ApiFormContent
  createdAt: string
  updatedAt: string
}

export const MARCA_FORMS = "/v1/identity/marca/application-forms"

type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>

const formPath = (id: string) => `${MARCA_FORMS}/${encodeURIComponent(id)}`

// Newest first, without the archived ones.
export async function listApplicationForms(request: Request) {
  return (await request<{ applicationForms?: ApplicationFormView[] }>("GET", MARCA_FORMS))?.applicationForms ?? []
}

export function getApplicationForm(request: Request, id: string) {
  return request<ApplicationFormView>("GET", formPath(id))
}

// A new form has one empty entry page.
export function createApplicationForm(request: Request, name: string) {
  return request<ApplicationFormView>("POST", MARCA_FORMS, { name })
}

// warnings never block: long_form says the form has more than 8 questions.
export function updateApplicationForm(request: Request, id: string, version: number, name: string, content: ApiFormContent) {
  return request<ApplicationFormView & { warnings: string[] }>("PUT", formPath(id), { name, version, content })
}

// The copy is a draft at version 1 with the same name and content.
export function duplicateApplicationForm(request: Request, id: string) {
  return request<ApplicationFormView>("POST", `${formPath(id)}/duplicate`)
}

// 409 application_form_is_default for the Brand's default form, 409
// application_form_in_use with campaignIds while a Campaign points to it.
export function archiveApplicationForm(request: Request, id: string) {
  return request<ApplicationFormView>("POST", `${formPath(id)}/archive`)
}
