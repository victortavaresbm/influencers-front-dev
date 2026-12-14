// Pure rules of the Entrega personalizada form (Configurações → Pontuação).
// The name is the Marca's free text: it goes only to the gamification, never
// to analytics nor to the browser's logs.
import type { BrandScoringRule, CustomDeliveryInput } from "../api/scoring"
import { parsePoints, toRow, type BrandTableRow } from "./brand-table"

// The gamification's limit (CustomDeliveryService.MAX_NAME_LENGTH).
export const CUSTOM_DELIVERY_NAME_MAX = 120

export type CustomDeliveryProblem = "nameRequired" | "nameTooLong" | "invalidPoints"

export type CustomDeliveryForm =
  | { ok: true; input: CustomDeliveryInput }
  | { ok: false; problem: CustomDeliveryProblem }

// What the Member typed, checked before any request.
export function readCustomDeliveryForm(name: string, points: string): CustomDeliveryForm {
  const trimmed = name.trim()
  if (!trimmed) return { ok: false, problem: "nameRequired" }
  if (trimmed.length > CUSTOM_DELIVERY_NAME_MAX) return { ok: false, problem: "nameTooLong" }
  const parsed = parsePoints(points)
  if (parsed === null) return { ok: false, problem: "invalidPoints" }
  return { ok: true, input: { name: trimmed, points: parsed } }
}

// A new Entrega enters the table at the end, as the API lists it; an edited
// one keeps its place.
export function upsertRow(rows: BrandTableRow[], saved: BrandScoringRule): BrandTableRow[] {
  const row = toRow(saved)
  return rows.some((current) => current.key === row.key) ? rows.map((current) => (current.key === row.key ? row : current)) : [...rows, row]
}

const PROBLEM_KEY = {
  nameRequired: "settings.scoring.customDelivery.error.nameRequired",
  nameTooLong: "settings.scoring.customDelivery.error.nameTooLong",
  invalidPoints: "settings.scoring.error.invalidPoints",
} as const

export function customDeliveryProblemKey(problem: CustomDeliveryProblem) {
  return PROBLEM_KEY[problem]
}

const ERROR_KEY = {
  invalid_custom_delivery: "settings.scoring.customDelivery.error.invalid",
  fact_type_not_found: "settings.scoring.error.notFound",
} as const

export function customDeliveryErrorKey(code: string): (typeof ERROR_KEY)[keyof typeof ERROR_KEY] | null {
  return Object.hasOwn(ERROR_KEY, code) ? ERROR_KEY[code as keyof typeof ERROR_KEY] : null
}
