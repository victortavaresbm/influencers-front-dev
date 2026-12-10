import type { FormAnswer, ResponseTracking, StepEvent } from "../mock-data/forms"

// Who is answering: always a logged-in Creator. There is no anonymous lead
// (architecture#49 rule 1): name and handle come from the Creator's account.
export interface FunnelRespondent {
  creatorId: string
  creatorName: string
  creatorHandle: string
}

export interface LeadProgress {
  answers: FormAnswer[]
  stage: string
  complete: boolean
  tracking?: ResponseTracking
  stepEvents?: StepEvent[]
}

export interface SaveLeadInput extends LeadProgress, FunnelRespondent {
  formId: string
}

// The lead to upsert for this step, or null when nobody is logged in.
export function leadToSave(formId: string, respondent: FunnelRespondent | undefined, progress: LeadProgress): SaveLeadInput | null {
  if (!respondent?.creatorId) return null
  return {
    formId,
    creatorId: respondent.creatorId,
    creatorName: respondent.creatorName,
    creatorHandle: respondent.creatorHandle,
    ...progress,
  }
}
