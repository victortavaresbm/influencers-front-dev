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

// A new form has one empty entry page, or a copy of the template's content.
export function createApplicationForm(request: Request, name: string, templateId?: string) {
  return request<ApplicationFormView>("POST", MARCA_FORMS, templateId ? { name, templateId } : { name })
}

// The Platform's ready forms, the same for every Brand; `padrao` comes first.
export interface ApiFormTemplate {
  id: string
  name: string
  // Empty for a template that fits any market.
  market: string
  variation: "quiz" | "application"
  tagline: string
  accent: string
  content: ApiFormContent
}

// A group of blocks the builder inserts in a page, never a field.
export interface ApiFormSection {
  id: string
  name: string
  description: string
  category: string
  blocks: ApiFormBlock[]
}

export async function listApplicationFormTemplates(request: Request) {
  return (await request<{ templates?: ApiFormTemplate[] }>("GET", `${MARCA_FORMS}/templates`))?.templates ?? []
}

export async function listApplicationFormSections(request: Request) {
  return (await request<{ sections?: ApiFormSection[] }>("GET", `${MARCA_FORMS}/sections`))?.sections ?? []
}

// warnings never block: long_form says the form has more than 8 questions.
export function updateApplicationForm(request: Request, id: string, version: number, name: string, content: ApiFormContent) {
  return request<ApplicationFormView & { warnings: string[] }>("PUT", formPath(id), { name, version, content })
}

// The copy is a draft at version 1 with the same name and content.
export function duplicateApplicationForm(request: Request, id: string) {
  return request<ApplicationFormView>("POST", `${formPath(id)}/duplicate`)
}

// Copies the draft at `version` as the next published version. 422
// application_form_flow_open names in `field` the page the flow cannot leave.
export function publishApplicationForm(request: Request, id: string, version: number) {
  return request<ApplicationFormView & { warnings: string[] }>("POST", `${formPath(id)}/publish`, { version })
}

// 409 application_form_is_default for the Brand's default form, 409
// application_form_in_use with campaignIds while a Campaign points to it.
export function archiveApplicationForm(request: Request, id: string) {
  return request<ApplicationFormView>("POST", `${formPath(id)}/archive`)
}

// The body is the image itself: PNG, JPEG or WebP up to 5 MB, sniffed by
// identity. The form's draft is unchanged: save publicUrl in its content.
export function uploadApplicationFormImage(request: Request, id: string, image: Blob) {
  return request<{ publicUrl: string }>("PUT", `${formPath(id)}/images`, image)
}

export interface MediaUploadSigned {
  // Takes one PUT of the file, with the signed Content-Type and size, for 15 minutes.
  uploadUrl: string
  publicUrl: string
  expiresAt: string
}

// Video (MP4 or WebM up to 50 MB) and audio (MP3 or M4A up to 10 MB) go
// straight to R2: the gateway cuts bodies at 5 MB.
export function requestMediaUpload(request: Request, id: string, kind: "video" | "audio", contentType: string, size: number) {
  return request<MediaUploadSigned>("POST", `${formPath(id)}/media-uploads`, { kind, contentType, size })
}
