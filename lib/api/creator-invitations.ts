// The Marca's Creator invitations as the identity answers them
// (CreatorInvitationController, api/openapi.yaml). Pure, so it runs under
// `node --test` without Next.
//
// The e-mail is personal data: nothing here stores it or logs it, it only
// travels in the request body.
import { ApiError, parseError, type HttpMethod } from "./client"

export type EmailSource = "meta" | "typed"

export type InvitationStatus = "sent" | "accepted" | "declined" | "expired" | "cancelled"

// ref is the screen's own key for the target; the identity echoes it back in
// missingEmail and never stores it. Without e-mail the target is skipped.
export interface InviteTarget {
  ref: string
  email?: string
  emailSource: EmailSource
}

export interface CreatorInvitation {
  id: string
  email: string
  emailSource: EmailSource
  invitedBy: string
  status: InvitationStatus
  expiresAt: string
  // How many times the chain was resent (0..2).
  resendCount: number
  createdAt: string
}

export interface InvitationBatch {
  invited: CreatorInvitation[]
  // Refs of the targets skipped for having no e-mail.
  missingEmail: string[]
}

export interface InvitationSettings {
  deadlineDays: number
}

export const CREATOR_INVITATIONS = "/v1/identity/marca/creator-invitations"
export const CREATOR_INVITATION_SETTINGS = "/v1/identity/marca/creator-invitation-settings"

type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>

function invitationPath(id: string, action: "cancel" | "resend") {
  return `${CREATOR_INVITATIONS}/${encodeURIComponent(id)}/${action}`
}

export async function inviteCreators(request: Request, targets: InviteTarget[]): Promise<InvitationBatch> {
  const batch = await request<InvitationBatch>("POST", CREATOR_INVITATIONS, { targets })
  return { invited: batch?.invited ?? [], missingEmail: batch?.missingEmail ?? [] }
}

export async function listInvitations(request: Request): Promise<CreatorInvitation[]> {
  const page = await request<{ invitations?: CreatorInvitation[] }>("GET", CREATOR_INVITATIONS)
  return page?.invitations ?? []
}

export function cancelInvitation(request: Request, id: string) {
  return request<CreatorInvitation>("POST", invitationPath(id, "cancel"))
}

// Answers the new invitation: the old one is cancelled and its link is gone.
export function resendInvitation(request: Request, id: string) {
  return request<CreatorInvitation>("POST", invitationPath(id, "resend"))
}

export function getInvitationSettings(request: Request) {
  return request<InvitationSettings>("GET", CREATOR_INVITATION_SETTINGS)
}

export function saveInvitationSettings(request: Request, deadlineDays: number) {
  return request<InvitationSettings>("PUT", CREATOR_INVITATION_SETTINGS, { deadlineDays })
}

// The invited Creator's side (me class: token, no Marca). The identity never
// answers an e-mail here.
export const MY_CREATOR_INVITATIONS = "/v1/identity/me/creator-invitations"
export const PUBLIC_CREATOR_INVITATIONS = "/v1/identity/public/creator-invitations"

export interface MyInvitation {
  id: string
  brandName: string
  expiresAt: string
  // The Brand's application form. Not in the identity's contract yet: when it
  // arrives, the accept goes straight to it (architecture#23, flow 1).
  formId?: string
}

export interface InvitationAnswered {
  id: string
  status: "accepted" | "declined"
  formId?: string
}

function answerPath(id: string, action: "accept" | "decline") {
  return `${MY_CREATOR_INVITATIONS}/${encodeURIComponent(id)}/${action}`
}

// 410 invitation_gone: cancelled (resent included), answered or expired.
export function openMyInvitation(request: Request, id: string) {
  return request<MyInvitation>("GET", `${MY_CREATOR_INVITATIONS}/${encodeURIComponent(id)}`)
}

// 409 invitation_email_unverified, 409 creator_required, 503 while Clerk is down.
export function acceptMyInvitation(request: Request, id: string) {
  return request<InvitationAnswered>("POST", answerPath(id, "accept"))
}

// 409 invitation_email_unverified, 503 while Clerk is down.
export function declineMyInvitation(request: Request, id: string) {
  return request<InvitationAnswered>("POST", answerPath(id, "decline"))
}

// The link in the e-mail: public, no token, always 204 (it reveals nothing).
// The gateway's public class only lets GET and HEAD through today, so a 405
// reaches the caller as an ApiError.
export async function unsubscribePublicInvitation(baseUrl: string, id: string, fetchImpl: typeof fetch = fetch): Promise<void> {
  if (!baseUrl) throw new ApiError(0, "api_not_configured")
  let res: Response
  try {
    res = await fetchImpl(`${baseUrl.replace(/\/+$/, "")}${PUBLIC_CREATOR_INVITATIONS}/${encodeURIComponent(id)}/unsubscribe`, {
      method: "POST",
      headers: { Accept: "application/problem+json" },
    })
  } catch {
    throw new ApiError(0, "network_error")
  }
  if (!res.ok) throw await parseError(res)
}
