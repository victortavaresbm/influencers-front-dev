// Starts a Campaign from another one or from a saved template. Pure, for `node --test`.
import type { WizardDraft } from "../stores/campaigns"

// What belongs to one Campaign only: its period, its cover (stored under the
// other Campaign), who was invited, and what ties the draft to the server.
const OWN_FIELDS = new Set<string>([
  "startDate", "endDate", "applicationStart", "applicationEnd", "endDateNotApplicable", "applicationEndNotApplicable",
  "coverImage", "inviteIds",
  "campaignId", "version", "status", "reservedId", "communityLink", "termsAccepted", "skippedSteps", "research",
] satisfies (keyof WizardDraft)[])

export function reusableContent(draft: WizardDraft): WizardDraft {
  return Object.fromEntries(Object.entries(draft).filter(([key]) => !OWN_FIELDS.has(key)))
}

export function reuseInto(current: WizardDraft, source: WizardDraft): WizardDraft {
  const { campaignId, version, status, reservedId, communityLink } = current
  const tied = { campaignId, version, status, reservedId, communityLink }
  return {
    ...reusableContent(source),
    ...Object.fromEntries(Object.entries(tied).filter(([, value]) => value !== undefined)),
  }
}

export function copyName(name: string | undefined) {
  const base = name?.trim()
  if (!base) return undefined
  return `${base.slice(0, 82)} (cópia)`
}
