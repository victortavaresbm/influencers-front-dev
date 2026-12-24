// What the Campaign's status lets the Member change in the wizard. Mirrors
// the gamification service's CampaignEditPolicy: here it only spares the
// Member a request that would fail; the server decides. Pure, for `node --test`.
import { ApiError } from "../api/client"
import type { CampaignStatus } from "../mock-data/campaigns"
import type { WizardDraft } from "../stores/campaigns"
import { podiumNeedsEndDate } from "./podium-step"
import type { WizardStepId } from "./wizard-steps"

const READ_ONLY: CampaignStatus[] = ["concluida", "cancelada", "arquivada"]

// Locked while RUNNING (CampaignEditPolicy.checkRunning).
const LOCKED_WHEN_RUNNING: (keyof WizardDraft)[] = [
  "startDate",
  "visibility",
  "commercialTerms",
  "fixedFeePerPost",
  "commissionModes",
  "commissionPercent",
  "commissionFixed",
  "scoringRules",
  "podium",
]

export function isReadOnly(status: CampaignStatus | undefined) {
  return status !== undefined && READ_ONLY.includes(status)
}

// The first field of the patch the status does not let change: "readOnly"
// for a closed Campaign, "endDate" for an end before today while RUNNING, and
// "endDateWithPodium" for taking the end date off a published Campaign that
// has a Pódio (`current` is the draft on screen). Giving a date to a Campaign
// that has none (Pódio added later) is a change that adds, so it passes.
export function blockedChange(status: CampaignStatus | undefined, patch: Partial<WizardDraft>, today: string, current?: WizardDraft): string | null {
  if (isReadOnly(status)) return "readOnly"
  const published = status === "aberta" || status === "em_execucao"
  const touchesEnd = "endDate" in patch || "endDateNotApplicable" in patch
  if (published && touchesEnd && current && !podiumNeedsEndDate(current) && podiumNeedsEndDate({ ...current, ...patch })) return "endDateWithPodium"
  if (status !== "em_execucao") return null
  const locked = LOCKED_WHEN_RUNNING.find((field) => field in patch)
  if (locked) return locked
  if (patch.endDate && patch.endDate < today) return "endDate"
  return null
}

// Steps whose every field is locked.
export function lockedSteps(status: CampaignStatus | undefined): WizardStepId[] {
  return status === "em_execucao" ? ["privacy", "terms", "scoring", "podium"] : []
}

export function availableActions(status: CampaignStatus | undefined) {
  return {
    cancel: status === "aberta" || status === "em_execucao",
    archive: status === "rascunho" || status === "concluida" || status === "cancelada",
  }
}

// Only a draft (saved or not) is published, and only with the terms accepted.
export function canPublish(draft: WizardDraft) {
  return (draft.status === undefined || draft.status === "rascunho") && draft.termsAccepted === true
}

const FIELD_LABEL: Record<string, string> = {
  startDate: "A data de início",
  endDate: "A data de fim",
  visibility: "A visibilidade",
  commercialTerms: "As condições comerciais",
  fixedFeePerPostCents: "O cachê por post",
  fixedFeePerPost: "O cachê por post",
  commissionModes: "O tipo de comissão",
  commissionPercent: "A comissão",
  commissionFixedCents: "A comissão fixa",
  commissionFixed: "A comissão fixa",
  scoringRules: "A pontuação",
  podium: "O Pódio",
}

export function lockedFieldText(field: string) {
  if (field === "readOnly") return "Esta Campanha está concluída, cancelada ou arquivada e não aceita mudanças."
  if (field === "endDateWithPodium") return "Com Pódio, a Campanha publicada precisa manter a data de fim: o Ranking fecha nela. Tire o Pódio antes, se for o caso."
  if (field === "endDate") return "Com a Campanha em execução, a data de fim só pode ser de hoje em diante."
  return `${FIELD_LABEL[field] ?? "Este campo"} não muda com a Campanha em execução.`
}

// The Campaign codes the wizard explains; null leaves the generic message.
export function campaignErrorText(err: unknown): string | null {
  if (!(err instanceof ApiError)) return null
  switch (err.code) {
    case "campaign_field_locked": {
      const field = err.problem?.field
      return lockedFieldText(typeof field === "string" ? field : "")
    }
    case "campaign_read_only":
      return lockedFieldText("readOnly")
    case "campaign_invalid_transition":
      return "O status atual não permite esta ação. Recarregue a página."
    case "campaign_already_published":
      return "Esta Campanha já foi publicada. Recarregue a página."
    case "campaign_terms_required":
      return "Aceite os termos da campanha para publicar."
    case "campaign_version_conflict":
      return "Esta Campanha foi alterada por outro Membro. Recarregue a página para ver a versão atual; o que está na tela não foi salvo."
    case "campaign_not_found":
      return "Esta Campanha não existe nesta Marca."
    default:
      return null
  }
}
