// Pure rules of the Creator invitations screens (CRM). E-mails are personal
// data: they live in component state only, never in localStorage nor in logs.
import { ApiError } from "../api/client"
import type { CreatorInvitation, InviteTarget } from "../api/creator-invitations"

// The identity's limits (CreatorInvitationSettings, ResendPolicy).
export const DEADLINE_MIN_DAYS = 7
export const DEADLINE_MAX_DAYS = 30
export const MAX_RESENDS = 2
// The identity refuses more than 100 targets in one request (InviteCreators.maxItems).
export const MAX_BATCH = 100

export function exceedsBatch(count: number) {
  return count > MAX_BATCH
}

interface Invitee {
  id: string
  email: string
}

// One target per selected Creator. An e-mail the Member typed (to fill a gap
// or to replace the one the Meta found) goes as `typed`; otherwise the Meta's
// goes as `meta`. A Creator with neither goes empty: the identity answers it
// in missingEmail.
export function buildTargets(creators: Invitee[], typed: Record<string, string>): InviteTarget[] {
  return creators.map((creator) => {
    const entered = (typed[creator.id] ?? "").trim()
    if (entered) return { ref: creator.id, email: entered.toLowerCase(), emailSource: "typed" }
    const known = creator.email.trim()
    return known ? { ref: creator.id, email: known.toLowerCase(), emailSource: "meta" } : { ref: creator.id, emailSource: "meta" }
  })
}

// The Creators the identity skipped, in the order they were selected.
export function needsEmail<T extends { id: string }>(creators: T[], missingEmail: string[]): T[] {
  const missing = new Set(missingEmail)
  return creators.filter((creator) => missing.has(creator.id))
}

// A plain shape check: the identity is the one that really validates.
export function isEmail(text: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text.trim())
}

export type DeadlineForm = { ok: true; days: number } | { ok: false }

// The deadline field: whole days, 7 to 30.
export function readDeadline(text: string): DeadlineForm {
  const value = text.trim()
  if (!/^\d+$/.test(value)) return { ok: false }
  const days = Number(value)
  return days >= DEADLINE_MIN_DAYS && days <= DEADLINE_MAX_DAYS ? { ok: true, days } : { ok: false }
}

// A sent invitation past its expiresAt is expired even when the identity's
// deadline job has not marked it yet: it cannot be resent nor cancelled.
export function effectiveStatus(invitation: CreatorInvitation, now: Date = new Date()): CreatorInvitation["status"] {
  return invitation.status === "sent" && new Date(invitation.expiresAt).getTime() <= now.getTime() ? "expired" : invitation.status
}

// Only an open invitation can be cancelled or resent; the chain allows 2 resends.
export function isOpen(invitation: CreatorInvitation, now: Date = new Date()) {
  return effectiveStatus(invitation, now) === "sent"
}

export function canResend(invitation: CreatorInvitation, now: Date = new Date()) {
  return isOpen(invitation, now) && invitation.resendCount < MAX_RESENDS
}

// A resend cancels the old invitation and creates a new one: the old link is
// gone from the list, and the new one takes its place at the top.
export function replaceResent(list: CreatorInvitation[], oldId: string, next: CreatorInvitation): CreatorInvitation[] {
  return [next, ...list.filter((invitation) => invitation.id !== oldId && invitation.id !== next.id)]
}

export function replaceInvitation(list: CreatorInvitation[], next: CreatorInvitation): CreatorInvitation[] {
  return list.map((invitation) => (invitation.id === next.id ? next : invitation))
}

// A refused resend of the 3-day wait says when it frees up (problem `retryAfter`).
export function resendAvailableAt(err: unknown): string | null {
  if (!(err instanceof ApiError) || err.code !== "resend_too_soon") return null
  const at = err.problem?.retryAfter
  return typeof at === "string" ? at : null
}

const ERROR_KEY = {
  resend_limit_reached: "invitations.error.resendLimitReached",
  resend_too_soon: "invitations.error.resendTooSoon",
  email_unsubscribed: "invitations.error.emailUnsubscribed",
  already_linked: "invitations.error.alreadyLinked",
  invitation_already_active: "invitations.error.alreadyActive",
  invitation_not_active: "invitations.error.notActive",
  invitation_deadline_out_of_range: "invitations.error.deadlineOutOfRange",
  invitation_not_found: "invitations.error.notFound",
  member_required: "invitations.error.memberRequired",
} as const

export type InvitationErrorKey = (typeof ERROR_KEY)[keyof typeof ERROR_KEY]

export function invitationErrorKey(code: string): InvitationErrorKey | null {
  return Object.hasOwn(ERROR_KEY, code) ? ERROR_KEY[code as keyof typeof ERROR_KEY] : null
}
