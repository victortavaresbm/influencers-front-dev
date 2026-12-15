// Pure rules of the Final Acceptance step. Whether the onboarding can be sent
// is the server's call (rule 1): it answers onboarding_incomplete with the list.
import { ApiError } from "../api/client"
import type { FinalAcceptanceVersion } from "../api/final-acceptance"

export const MAX_CONTRACT_BYTES = 10 * 1024 * 1024
export const MIN_DEADLINE_DAYS = 7
export const MAX_DEADLINE_DAYS = 30

export type ContractFileProblem = "contract_not_pdf" | "contract_empty" | "contract_too_large"

// A first filter for the file picker; the identity sniffs the content again.
export function contractFileProblem(file: { type: string; name: string; size: number }): ContractFileProblem | null {
  const looksPdf = file.type === "application/pdf" || (file.type === "" && file.name.toLowerCase().endsWith(".pdf"))
  if (!looksPdf) return "contract_not_pdf"
  if (file.size <= 0) return "contract_empty"
  if (file.size > MAX_CONTRACT_BYTES) return "contract_too_large"
  return null
}

// The server's list behind a 409 onboarding_incomplete.
export function missingFromError(err: unknown): string[] {
  if (!(err instanceof ApiError) || err.code !== "onboarding_incomplete") return []
  const missing = err.problem?.missing
  return Array.isArray(missing) ? missing.filter((code): code is string => typeof code === "string") : []
}

export type VersionState = NonNullable<FinalAcceptanceVersion["outcome"]> | "pending"

export function versionOutcome(version: Pick<FinalAcceptanceVersion, "outcome">): VersionState {
  return version.outcome ?? "pending"
}

export function deadlineInvalid(days: number) {
  return !Number.isInteger(days) || days < MIN_DEADLINE_DAYS || days > MAX_DEADLINE_DAYS
}
