// The Marca's Creator invitations as the identity answers them
// (CreatorInvitationController, api/openapi.yaml). Pure, so it runs under
// `node --test` without Next.
//
// The e-mail is personal data: nothing here stores it or logs it, it only
// travels in the request body.
import type { HttpMethod } from "./client"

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
