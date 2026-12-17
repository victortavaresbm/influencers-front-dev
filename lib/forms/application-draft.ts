// The signed-in Creator answering a form through identity (architecture#49,
// flow 3): each page is saved and identity says which page comes next; the
// send carries the Brand's application terms accepted. No score, weight nor
// rule reaches the browser (rule 8), and the answers live on the server, not
// in storage. Pure, for `node --test`.
import { ApiError } from "../api/client"
import { reapplyWaitAt } from "../crm/entry-funnel"
import { saveDraftPage, startDraft, submitDraft, type ApiAnswer, type ApplicationDraft, type Request } from "../api/application-drafts"
import { afterSignUpUrl } from "../auth/creator-routing"
import type { MessageKey } from "../i18n"
import type { FormAnswer } from "../mock-data/forms"

export interface DraftCalls {
  request: Request
  // Asks the Platform terms in force (terms_version_outdated); true once accepted.
  askTerms: () => Promise<boolean>
  // The page to come back to after the registration.
  returnTo: string
}

// Why there is no form to answer, or the answer stopped.
export type DraftStop =
  | { status: "register"; href: string }
  // A Member of the Brand or a Creator with an active Vínculo: no form.
  | { status: "blocked" }
  | { status: "in_review" }
  // In review or in onboarding: the Campaign became one more request.
  | { status: "requested" }
  // Also a Brand lead's form.
  | { status: "not_found" }
  // The Campaign is not registered for applications yet.
  | { status: "retry" }
  // The Brand rejected this Creator: waits until then to apply again.
  | { status: "wait"; retryAfter: string | null }
  | { status: "closed"; message: MessageKey }
  | { status: "failed"; error: unknown }

export type DraftOpen = { status: "draft"; draft: ApplicationDraft } | DraftStop
export type PageSave = { status: "page"; pageId: string } | { status: "invalid"; questionIds: string[] } | DraftStop
export type DraftSend = { status: "sent"; pageId: string } | { status: "terms_outdated" } | { status: "invalid"; pageId: string } | DraftStop

const BLOCKED = new Set(["linked_creator", "member_cannot_apply"])
const IN_REVIEW = new Set(["application_pending", "application_draft_submitted"])
const NOT_FOUND = new Set(["application_form_not_found", "application_draft_not_found", "application_draft_page_not_found"])
const RETRY = new Set(["campaign_pending", "campaign_not_ready"])
const CLOSED: Record<string, MessageKey> = {
  application_form_archived: "forms.noLongerAccepting",
  application_closed: "forms.noLongerAccepting",
  creator_blocked: "forms.creatorBlocked",
  brand_suspended: "forms.brandSuspended",
  campaign_unavailable: "forms.campaignUnavailable",
}

function stop(err: unknown, returnTo: string): DraftStop {
  const code = err instanceof ApiError ? err.code : ""
  if (code === "creator_registration_incomplete") return { status: "register", href: afterSignUpUrl(null, "creator", returnTo) }
  if (BLOCKED.has(code)) return { status: "blocked" }
  if (IN_REVIEW.has(code)) return { status: "in_review" }
  if (NOT_FOUND.has(code)) return { status: "not_found" }
  if (code === "reapply_not_yet") return { status: "wait", retryAfter: reapplyWaitAt(err) }
  if (RETRY.has(code)) return { status: "retry" }
  if (CLOSED[code]) return { status: "closed", message: CLOSED[code] }
  return { status: "failed", error: err }
}

// The Platform terms pending answer 409 terms_version_outdated: the Creator
// accepts them and the call goes once more.
async function withTerms<T>(ctx: DraftCalls, call: () => Promise<T>): Promise<T> {
  try {
    return await call()
  } catch (err) {
    if (!(err instanceof ApiError) || err.code !== "terms_version_outdated" || !(await ctx.askTerms())) throw err
    return call()
  }
}

// ?origin= on the form's page: an accepted invitation, or Opportunities.
// Anything else is the public link.
export function draftOrigin(search: string): ApplicationDraft["origin"] {
  const origin = new URLSearchParams(search).get("origin")
  return origin === "invitation" || origin === "opportunities" ? origin : "public_link"
}

// Starts the application or resumes the one in progress in the Brand. An
// invitation already used (invitation_required) opens as the public link.
export async function openDraft(
  ctx: DraftCalls,
  formId: string,
  campaignId?: string,
  origin: ApplicationDraft["origin"] = "public_link",
): Promise<DraftOpen> {
  const start = (from: ApplicationDraft["origin"]) =>
    withTerms(ctx, () => startDraft(ctx.request, formId, campaignId ? { campaignId, origin: from } : { origin: from }))
  try {
    let answer
    try {
      answer = await start(origin)
    } catch (err) {
      if (origin !== "invitation" || !(err instanceof ApiError) || err.code !== "invitation_required") throw err
      answer = await start("public_link")
    }
    if ("status" in answer) return { status: campaignId ? "requested" : "in_review" }
    return { status: "draft", draft: answer }
  } catch (err) {
    return stop(err, ctx.returnTo)
  }
}

type DraftPage = ApplicationDraft["content"]["pages"][number]

function pageQuestionIds(page: DraftPage) {
  return page.blocks.flatMap((block) => (block.type === "field" && typeof block.questionId === "string" ? [block.questionId] : []))
}

// Saves the page's answers; identity picks the next page from the button.
export async function savePage(ctx: DraftCalls, draftId: string, page: DraftPage, answers: FormAnswer[], actionBlockId: string): Promise<PageSave> {
  const here = new Set(pageQuestionIds(page))
  const body: Record<string, ApiAnswer> = {}
  for (const answer of answers) if (here.has(answer.questionId)) body[answer.questionId] = answer.value
  try {
    const saved = await withTerms(ctx, () => saveDraftPage(ctx.request, draftId, page.id, body, actionBlockId))
    return { status: "page", pageId: saved.nextPageId ?? saved.currentPageId }
  } catch (err) {
    // A refused answer names its question.
    if (err instanceof ApiError && err.status === 422 && err.field) return { status: "invalid", questionIds: [err.field] }
    return stop(err, ctx.returnTo)
  }
}

// Sends with the Brand's terms version accepted; the final page shows after.
export async function sendDraft(ctx: DraftCalls, draftId: string, termsVersion: number, finalPageId: string): Promise<DraftSend> {
  try {
    await withTerms(ctx, () => submitDraft(ctx.request, draftId, termsVersion))
    return { status: "sent", pageId: finalPageId }
  } catch (err) {
    if (err instanceof ApiError && err.code === "application_terms_outdated") return { status: "terms_outdated" }
    // A refused answer names its page.
    if (err instanceof ApiError && err.status === 422 && err.field) return { status: "invalid", pageId: err.field }
    return stop(err, ctx.returnTo)
  }
}

export interface DraftScreen {
  pageId: string
  // The pages Back returns to.
  history: string[]
  answers: FormAnswer[]
  // The last page is saved and the final one is next: the terms come first.
  confirm: boolean
  // The profile and the social accounts go with the application.
  shareNotice: boolean
}

// Where the player opens a draft: its current page, or the last page answered
// with the terms asked when only the send is missing.
export function draftScreen(draft: ApplicationDraft): DraftScreen {
  const answers = Object.entries(draft.answers).map(([questionId, value]) => ({ questionId, value }))
  const visited = draft.visitedPageIds
  const current = draft.content.pages.find((page) => page.id === draft.currentPageId)
  if (current?.final && visited.length > 0) {
    return { pageId: visited[visited.length - 1], history: visited.slice(0, -1), answers, confirm: true, shareNotice: true }
  }
  const at = visited.indexOf(draft.currentPageId)
  return {
    pageId: draft.currentPageId,
    history: at >= 0 ? visited.slice(0, at) : visited,
    answers,
    confirm: false,
    shareNotice: true,
  }
}
