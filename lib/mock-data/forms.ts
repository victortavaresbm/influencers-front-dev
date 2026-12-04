export type QuestionType =
  | "short_text"
  | "long_text"
  | "single_choice"
  | "multiple_choice"
  | "yes_no"
  | "number"
  | "link"
  | "social_links"
  | "email"
  | "phone"
  | "date"
  | "video_response"

import { invalidSocialFields, socialLinksFilled, socialLinksText } from "../forms/social-links"
import type { FormSite } from "@/lib/mock-data/form-site"

export type FormStatus = "rascunho" | "publicado" | "inativo" | "arquivado"
export type FormScope = "brand" | "campaign"
export type FormTemplate = "blank" | "creator" | "affiliate"

export type MatchWeight = 0 | 1 | 2 | 3

export interface QuestionMatch {
  weight: MatchWeight
  ideal?: string[]
}

export interface FormQuestion {
  id: string
  type: QuestionType
  title: string
  help?: string
  required: boolean
  options?: string[]
  match?: QuestionMatch
}

export interface ApplicationForm {
  id: string
  organizationId: string
  organizationName: string
  scope: FormScope
  campaignId?: string
  title: string
  description: string
  status: FormStatus
  questions: FormQuestion[]
  brandSummary?: string
  site?: FormSite
  createdAt: string
  updatedAt: string
}

export type AnswerValue = string | string[]

export interface FormAnswer {
  questionId: string
  value: AnswerValue
}

export type Device = "desktop" | "mobile" | "tablet"

export type StepEventKind = "enter" | "advance" | "back" | "click" | "submit"

export interface StepEvent {
  pageId: string
  kind: StepEventKind
  at: string
  blockId?: string
}

// Marketing attribution captured from the public link's URL (UTMs, fbclid) and
// inferred channel/device. Present on leads that came through a shared funnel.
export interface ResponseTracking {
  channel?: string
  destination?: string
  fbclid?: string
  utmSource?: string
  utmMedium?: string
  utmCampaign?: string
  utmContent?: string
  utmTerm?: string
  device?: Device
}

export type LeadDecision = "pendente" | "aceito" | "rejeitado"

export interface FormResponse {
  id: string
  formId: string
  // Session that ties incremental (per-page) saves to the same lead. Anonymous
  // visitors get a client-generated id; logged-in creators reuse their id.
  sessionId: string
  creatorId?: string
  creatorName: string
  creatorHandle: string
  leadEmail?: string
  submittedAt: string
  updatedAt?: string
  // A lead is complete once it reaches a final page; partial leads show in the
  // Respostas table with an "incompleto" badge and feed drop-off analytics.
  complete: boolean
  stage: string
  answers: FormAnswer[]
  matchScore?: number
  // Brand decision on the application. Missing means still pending.
  decision?: LeadDecision
  tracking?: ResponseTracking
  stepEvents?: StepEvent[]
}

// Seeded per-funnel performance numbers (there is no real traffic): the funnel
// counts, device/source/UTM splits, a timeline and a 0–100 health score.
export interface FunnelStageCount {
  pageId?: string
  label: string
  count: number
}

export interface FunnelAnalytics {
  formId: string
  visitors: number
  responses: number
  leads: number
  completions: number
  score: number
  byDevice: { device: Device; count: number }[]
  bySource: { source: string; count: number }[]
  byUtm: { campaign: string; count: number }[]
  timeline: { date: string; visitors: number; responses: number; leads: number }[]
  funnel: FunnelStageCount[]
}

export const QUESTION_TYPES: QuestionType[] = [
  "short_text",
  "long_text",
  "single_choice",
  "multiple_choice",
  "yes_no",
  "number",
  "link",
  "social_links",
  "email",
  "phone",
  "date",
  "video_response",
]

export function isChoiceType(type: QuestionType) {
  return type === "single_choice" || type === "multiple_choice"
}

export function createQuestion(type: QuestionType, partial?: Partial<FormQuestion>): FormQuestion {
  const social = type === "social_links"
  return {
    id: `q_${crypto.randomUUID()}`,
    type,
    title: social ? "Links das redes sociais" : "",
    help: social ? "Instagram, TikTok ou YouTube. Pelo menos um." : undefined,
    required: true,
    options: isChoiceType(type) ? ["", ""] : undefined,
    ...partial,
    ...(isChoiceType(type) && !partial?.options ? { options: ["", ""] } : {}),
  }
}

const CREATOR_SEEDS: Omit<FormQuestion, "id">[] = [
  { type: "short_text", title: "Qual é o seu nome artístico?", required: true },
  { type: "social_links", title: "Links das redes sociais", help: "Instagram, TikTok ou YouTube. Pelo menos um.", required: true },
  {
    type: "single_choice",
    title: "Qual nicho combina mais com você?",
    required: true,
    options: ["Beleza", "Moda", "Lifestyle", "Fitness", "Outro"],
  },
  { type: "long_text", title: "Por que você combina com esta marca?", required: true },
  { type: "yes_no", title: "Você já trabalhou com esta marca?", required: true },
]

const AFFILIATE_SEEDS: Omit<FormQuestion, "id">[] = [
  { type: "short_text", title: "Qual é o seu canal principal de divulgação?", required: true },
  {
    type: "single_choice",
    title: "Onde você mais vende?",
    required: true,
    options: ["Instagram", "TikTok", "YouTube", "Blog", "WhatsApp"],
  },
  { type: "number", title: "Qual o tamanho aproximado da sua audiência?", required: true },
  { type: "long_text", title: "Como você divulga ofertas e cupons?", required: true },
  { type: "social_links", title: "Links das redes sociais", help: "Instagram, TikTok ou YouTube. Pelo menos um.", required: true },
]

export function questionsFromTemplate(template: FormTemplate): FormQuestion[] {
  const seeds = template === "creator" ? CREATOR_SEEDS : template === "affiliate" ? AFFILIATE_SEEDS : null
  if (!seeds) return [createQuestion("short_text")]
  return seeds.map((seed) => createQuestion(seed.type, seed))
}

export type FunnelIssue = "title" | "campaign" | "question" | "options" | "final" | "deadend"

// All reasons a funnel can't be published yet. A landing-only funnel has no
// questions to validate; every non-final page must have a CTA that advances.
export function funnelIssues(
  form: Pick<ApplicationForm, "title" | "scope" | "campaignId" | "questions" | "site">,
): FunnelIssue[] {
  const issues: FunnelIssue[] = []
  if (!form.title.trim()) issues.push("title")
  if (form.scope === "campaign" && !form.campaignId) issues.push("campaign")
  for (const question of form.questions) {
    if (!question.title.trim()) {
      issues.push("question")
      break
    }
    if (isChoiceType(question.type) && (question.options ?? []).filter((o) => o.trim()).length < 2) {
      issues.push("options")
      break
    }
  }
  const site = form.site
  if (site) {
    if (!site.pages.some((page) => page.final)) issues.push("final")
    const advances = (page: FormSite["pages"][number]) =>
      page.blocks.some((block) =>
        block.type === "button"
          ? block.action.kind === "page"
          : (block.type === "banner" || block.type === "announcement") &&
            block.ctaLabel.trim() !== "" &&
            block.action.kind === "page",
      )
    if (site.pages.some((page) => !page.final && !advances(page))) issues.push("deadend")
  }
  return issues
}

export function canPublish(
  form: Pick<ApplicationForm, "title" | "scope" | "campaignId" | "questions" | "site">,
) {
  return funnelIssues(form).length === 0
}

export function answerFilled(question: FormQuestion, value: AnswerValue | undefined) {
  if (question.type === "social_links") return socialLinksFilled(value)
  if (Array.isArray(value)) return value.some((item) => item.trim())
  return typeof value === "string" && value.trim().length > 0
}

export function answerAccepted(question: FormQuestion, value: AnswerValue | undefined) {
  if (question.type === "social_links" && invalidSocialFields(value).length > 0) return false
  if (question.required && !answerFilled(question, value)) return false
  return true
}

export function answerText(
  question: FormQuestion | undefined,
  value: AnswerValue | undefined,
  labels: { yes: string; no: string; empty: string },
) {
  if (!answerFilled(question ?? { id: "", type: "short_text", title: "", required: false }, value)) return labels.empty
  if (question?.type === "social_links") return socialLinksText(value) || labels.empty
  if (Array.isArray(value)) return value.filter((item) => item.trim()).join(", ")
  if (question?.type === "yes_no") {
    if (value === "yes") return labels.yes
    if (value === "no") return labels.no
  }
  return value ?? labels.empty
}

// Forms and their responses have no backend yet.
export const FORMS: ApplicationForm[] = []

export const FORM_RESPONSES: FormResponse[] = []
