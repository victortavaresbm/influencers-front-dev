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

// Every Campaign uses the default form; drafts already started keep theirs.
// 409 application_form_not_published for a form that was never published.
export function setDefaultApplicationForm(request: Request, id: string) {
  return request<ApplicationFormView>("POST", `${formPath(id)}/default`)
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

// The Brand's review of its forms' applications (identity
// internal/applicationform/review_handler.go). Name, email, phone and
// handles are personal data: keep them in the screen's state only.
export interface ReviewedApplication {
  id: string
  creatorId: string
  // submitted, rejected or approved; only submitted can be decided.
  status: string
  name: string
  email: string
  phone: string
  handles: Record<string, string>
  // null for an application sent before the form existed.
  score: number | null
  origin?: string
  // The id of the page the Creator ended on.
  stage?: string
  formVersion?: number
  // The Campaigns of interest, the send's one first.
  campaignIds: string[]
  createdAt: string
}

export interface ApplicationAnswers extends ReviewedApplication {
  formId?: string
  // null when no terms were accepted.
  termsVersion: number | null
  // The questions of the version the Creator answered, never the current one.
  questions: ApiFormContent["questions"]
  // By question id: a list for a multiple choice, else the text.
  answers: Record<string, string | string[]>
}

// Empty fields match every application.
export interface ReviewFilters {
  status: string
  stage: string
  q: string
}

function reviewQuery(filters: ReviewFilters, extra: Record<string, string> = {}) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries({ ...filters, ...extra })) {
    if (value.trim()) params.set(key, value.trim())
  }
  const query = params.toString()
  return query ? `?${query}` : ""
}

// Newest first, 50 per page; nextCursor is absent on the last one.
export function listApplications(request: Request, formId: string, filters: ReviewFilters, cursor = "") {
  return request<{ applications: ReviewedApplication[]; nextCursor?: string }>(
    "GET",
    `${formPath(formId)}/applications${reviewQuery(filters, { cursor })}`,
  )
}

// Every application the filters match, as CSV with the columns in order.
export function exportApplications(request: Request, formId: string, filters: ReviewFilters, columns: string[]) {
  return request<string>("GET", `${formPath(formId)}/applications.csv${reviewQuery(filters, { columns: columns.join(",") })}`)
}

export function applicationAnswers(request: Request, id: string) {
  return request<ApplicationAnswers>("GET", `/v1/identity/marca/applications/${encodeURIComponent(id)}/answers`)
}

// 409 application_not_pending once the application was decided. Approving also
// opens the onboarding (409 onboarding_open, brand_suspended, already_linked,
// member_cannot_be_creator): `onboardingId` is its id; `linkId` is deprecated
// and always empty, the Final Acceptance opens the Vínculo. `campaignIds`
// approves, with the entry, Campaigns asked for in this application (422
// campaign_not_requested otherwise); an empty list approves the entry alone.
export function decideApplication(request: Request, id: string, decision: "approve" | "reject", campaignIds?: string[]) {
  const body = decision === "approve" && campaignIds ? { campaignIds } : undefined
  return request<{ id: string; status: string; onboardingId?: string }>("POST", `/v1/identity/marca/applications/${encodeURIComponent(id)}/${decision}`, body)
}

// Every application of the Brand, decided ones included, newest first.
export async function listMarcaApplications(request: Request) {
  const result = await request<{ applications: Omit<ReviewedApplication, "score">[] }>("GET", "/v1/identity/marca/applications")
  return result?.applications ?? []
}

// How a form did in a period (identity internal/applicationform/performance.go):
// counts only, never a Creator id. Days are civil days in Brasília.
export interface ApplicationFormPerformance {
  from: string
  to: string
  // Anonymous views of the public page.
  visits: number
  // Drafts started in the period, and the ones of them sent in it.
  started: number
  submitted: number
  // submitted / started; 0 when nothing started.
  completionRate: number
  // null when nothing was sent.
  avgSecondsToSubmit: number | null
  devices: { mobile: number; tablet: number; desktop: number }
  sources: { link: number; campaign: number }
  // Most first; an absent UTM is "".
  utms: { source: string; medium: string; campaign: string; visits: number }[]
  // Drafts that saved each page, most first.
  funnel: { pageId: string; drafts: number }[]
  timeline: { day: string; visits: number; started: number; submitted: number }[]
}

// Without a period identity answers the last 30 days. 400 invalid_period for
// `to` before `from` or more than 366 days.
export function getApplicationFormPerformance(request: Request, id: string, period: { from?: string; to?: string } = {}) {
  const params = new URLSearchParams()
  if (period.from) params.set("from", period.from)
  if (period.to) params.set("to", period.to)
  const query = params.toString()
  return request<ApplicationFormPerformance>("GET", `${formPath(id)}/performance${query ? `?${query}` : ""}`)
}
