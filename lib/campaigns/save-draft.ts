// Saves the wizard draft in the gamification service: POST the first time,
// then PUT with the version the Member has. The outcomes the wizard shows
// come back as values; any other error is thrown for the caller. Pure, for
// `node --test`.
import { ApiError, type HttpMethod } from "../api/client"
import { createCampaign, updateCampaign } from "../api/campaigns"
import type { WizardDraft } from "../stores/campaigns"
import { toApi } from "./api-mapping"
import type { WizardStepId } from "./wizard-steps"

type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>

export type SaveResult =
  | { status: "saved"; id: string; version: number }
  // Another Member saved first: reload, the local edits stay on screen.
  | { status: "conflict" }
  | { status: "invalid"; code: string; stepId: WizardStepId; field?: string }

// The wizard step that asks each field the server may reject.
const FIELD_STEP: Record<string, WizardStepId> = {
  name: "identity",
  startDate: "identity",
  endDate: "identity",
  applicationStart: "identity",
  applicationEnd: "identity",
  brandWebsite: "website",
  strategy: "strategy",
  tactics: "tactics",
  audienceCountry: "audience",
  audienceAges: "audience",
  audienceNotes: "audience",
  niches: "creator",
  targetNetworks: "creator",
  targetNiches: "creator",
  minFollowers: "creator",
  maxFollowers: "creator",
  minEngagement: "creator",
  creatorLocation: "creator",
  creatorLanguage: "creator",
  audienceTiers: "creator",
  requiredCreatorFields: "creator",
  visibility: "privacy",
  recommendToMatching: "recommend",
  applicationCap: "cap",
  commercialTerms: "terms",
  fixedFeePerPostCents: "budget",
  commissionModes: "budget",
  commissionPercent: "budget",
  commissionFixedCents: "budget",
  budgetCents: "budget",
  maxCreators: "budget",
  bannerOffer: "budget",
  bannerShowItems: "budget",
  seedingMode: "budget",
  daysToPost: "budget",
  seedingProducts: "budget",
  storeProducts: "budget",
  description: "brief",
  doList: "brief",
  dontList: "brief",
  productCategories: "scope",
  contentFormats: "scope",
  formatQuantities: "scope",
  mandatoryHashtags: "scope",
  mandatoryMentions: "scope",
  successTargets: "metrics",
  scoringRules: "scoring",
  podium: "podium",
}

// Codes whose step does not depend on a field.
const CODE_STEP: Record<string, WizardStepId> = {
  campaign_invalid_period: "identity",
  campaign_invalid_application_window: "identity",
  invalid_scoring_rule: "scoring",
  fact_type_not_found: "scoring",
  fact_type_platform_only: "scoring",
  fact_type_per_block_only: "scoring",
  custom_delivery_every_one_only: "scoring",
}

function fieldOf(err: ApiError) {
  const field = err.problem?.field
  // A list item comes as "seedingProducts[0].name": the step is the list's.
  return typeof field === "string" ? field.replace(/[[.].*$/, "") : undefined
}

export async function saveDraft(request: Request, draft: WizardDraft): Promise<SaveResult> {
  const body = toApi(draft)
  try {
    const view =
      draft.campaignId && draft.version !== undefined
        ? await updateCampaign(request, draft.campaignId, draft.version, body)
        : await createCampaign(request, body)
    return { status: "saved", id: view.id, version: view.version }
  } catch (err) {
    if (!(err instanceof ApiError)) throw err
    if (err.code === "campaign_version_conflict") return { status: "conflict" }
    if (err.status !== 422) throw err
    const field = fieldOf(err)
    const stepId = CODE_STEP[err.code] ?? (field ? FIELD_STEP[field] : undefined) ?? "preview"
    return field ? { status: "invalid", code: err.code, stepId, field } : { status: "invalid", code: err.code, stepId }
  }
}
