// Publishing, cancelling and archiving in the gamification service. Publish
// saves the screen first, so what goes live is what the Member sees. Pure,
// for `node --test`.
import type { HttpMethod } from "../api/client"
import { changeCampaignState, publishCampaign } from "../api/campaigns"
import type { CampaignStatus } from "../mock-data/campaigns"
import type { WizardDraft } from "../stores/campaigns"
import { podiumNeedsEndDate } from "./podium-step"
import { statusFromApi } from "./api-mapping"
import { saveDraft, type SaveResult } from "./save-draft"

type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>

export type PublishResult =
  | { status: "published"; id: string; version: number; campaignStatus: CampaignStatus }
  // Saved, but the server did not publish: the screen keeps the new version.
  | { status: "publish_failed"; id: string; version: number; error: unknown }
  | Exclude<SaveResult, { status: "saved" }>

export async function publishDraft(request: Request, draft: WizardDraft): Promise<PublishResult> {
  // The server refuses it too (422 on endDate); this spares the request and
  // takes the Member to the date.
  if (podiumNeedsEndDate(draft)) return { status: "invalid", code: "campaign_invalid", stepId: "identity", field: "endDate" }
  const saved = await saveDraft(request, draft)
  if (saved.status !== "saved") return saved
  let view
  try {
    view = await publishCampaign(request, saved.id, saved.version)
  } catch (error) {
    return { status: "publish_failed", id: saved.id, version: saved.version, error }
  }
  return { status: "published", id: view.id, version: view.version, campaignStatus: statusFromApi(view.status) }
}

export async function changeState(request: Request, id: string, version: number, action: "cancel" | "archive") {
  const view = await changeCampaignState(request, id, version, action)
  return { version: view.version, campaignStatus: statusFromApi(view.status) }
}
