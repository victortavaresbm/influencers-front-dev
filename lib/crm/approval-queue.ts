// The CRM's "Aguardando aprovação" queue: identity's pending Applications
// joined with gamification's pending Campaign requests, one row per decision.
// Pure, so it runs under `node --test` without Next.
import type { ReviewedApplication } from "../api/application-forms"
import type { BrandCreator } from "../api/brand-creators"
import type { MarcaParticipation, ParticipationReason } from "../api/participations"

export type QueueApplication = Pick<ReviewedApplication, "id" | "creatorId" | "status" | "name" | "handles" | "campaignIds" | "createdAt">

// entry: an Application with no Campaign; entry_campaign: an Application with
// Campaigns asked for; campaign: a Campaign request whose entry is not in the queue.
export type QueueKind = "entry" | "entry_campaign" | "campaign"

export const QUEUE_KIND_LABEL: Record<QueueKind, string> = {
  entry: "Entrada na Marca",
  entry_campaign: "Entrada na Marca + Campanha",
  campaign: "Só Campanha",
}

export interface QueueCampaign {
  participationId: string
  campaignId: string
  name: string
  reason: ParticipationReason | null
}

export interface QueueRow {
  // The Application's id, or the participation's for a campaign row.
  id: string
  kind: QueueKind
  creatorId: string
  name: string
  handle: string
  createdAt: string
  // Set for entry rows: the one decideApplication takes.
  applicationId?: string
  campaigns: QueueCampaign[]
  // Only a campaign row with the entry approved or an active Vínculo.
  entryApproved: boolean
  // Decided already; the other service has not caught up yet.
  processing: boolean
}

export type QueueAction = "approve_both" | "approve_entry" | "reject_entry" | "approve_campaign" | "reject_campaign"

const firstHandle = (handles: Record<string, string> | undefined) => Object.values(handles ?? {})[0] ?? ""

const toCampaign = (item: MarcaParticipation): QueueCampaign => ({
  participationId: item.id,
  campaignId: item.campaignId,
  name: item.campaignName,
  reason: item.reason,
})

// Newest first. An Application and its Campaign requests make one row, never two.
export function buildQueue(applications: QueueApplication[], participations: MarcaParticipation[], creators: BrandCreator[]): QueueRow[] {
  const pending = participations.filter((item) => item.status === "PENDING")
  const decided = new Set(applications.filter((app) => app.status !== "submitted").map((app) => app.id))
  const entryRows: QueueRow[] = applications
    .filter((app) => app.status === "submitted")
    .map((app) => {
      const campaigns = pending.filter((item) => item.applicationId === app.id).map(toCampaign)
      return {
        id: app.id,
        kind: campaigns.length > 0 ? "entry_campaign" : "entry",
        creatorId: app.creatorId,
        name: app.name,
        handle: firstHandle(app.handles),
        createdAt: app.createdAt,
        applicationId: app.id,
        campaigns,
        entryApproved: false,
        processing: false,
      }
    })
  const inEntryRows = new Set(entryRows.map((row) => row.id))
  const byId = new Map(creators.map((creator) => [creator.id, creator]))
  const campaignRows: QueueRow[] = pending
    .filter((item) => !item.applicationId || !inEntryRows.has(item.applicationId))
    .map((item) => ({
      id: item.id,
      kind: "campaign",
      creatorId: item.creatorId,
      name: byId.get(item.creatorId)?.name ?? "",
      handle: firstHandle(byId.get(item.creatorId)?.handles),
      createdAt: item.createdAt,
      campaigns: [toCampaign(item)],
      entryApproved: item.entryApproved,
      // The Application was decided but gamification still holds the old state.
      processing: !item.entryApproved && !!item.applicationId && decided.has(item.applicationId),
    }))
  return [...entryRows, ...campaignRows].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

// ADR 0013: a Campaign is never approved without the entry.
export function queueActions(row: QueueRow): QueueAction[] {
  if (row.processing) return []
  if (row.kind === "campaign") return row.entryApproved ? ["approve_campaign", "reject_campaign"] : ["reject_campaign"]
  return row.kind === "entry_campaign" ? ["approve_both", "approve_entry", "reject_entry"] : ["approve_entry", "reject_entry"]
}

// The Campaigns sent with the entry: only the checked ones, none when approving the entry alone.
export function approvalCampaignIds(row: QueueRow, checked: Set<string>, mode: "both" | "entry"): string[] {
  if (mode === "entry") return []
  return row.campaigns.filter((campaign) => checked.has(campaign.campaignId)).map((campaign) => campaign.campaignId)
}

// A full Campaign keeps the request in the queue with the reason in sight.
export function keepAfterCampaignError(rows: QueueRow[], rowId: string, code: string): QueueRow[] {
  if (code !== "campaign_full") return rows
  return rows.map((row) =>
    row.id === rowId ? { ...row, campaigns: row.campaigns.map((campaign) => ({ ...campaign, reason: "CAMPAIGN_FULL" as const })) } : row,
  )
}

export function reasonLabel(reason: ParticipationReason | null): string {
  if (reason === "CAMPAIGN_FULL") return "Campanha lotada"
  if (reason === "APPLICATION_CAP") return "Teto de candidaturas"
  if (reason === "APPLICATION_REJECTED") return "Candidatura recusada"
  return ""
}
