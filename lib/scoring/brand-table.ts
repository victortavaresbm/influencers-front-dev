// Pure rules of the Marca's scoring table (Configurações → Pontuação).
import type { BrandScoringRule } from "../api/scoring"

// Kinds that never belong in the Marca's table: a publication metric scores
// only inside a Campanha and the Indicação gives only Pontos da Plataforma.
// The API already leaves them out; the screen does not trust a new server.
const HIDDEN_KINDS = new Set(["post_metric", "referral"])

// Entregas personalizadas change through their own route, not this table's PUT.
const READ_ONLY_KINDS = new Set(["custom_delivery"])

export type ScoringBadge = "suggested" | "customized" | "unset"

// A row as the screen shows it. Built field by field: nothing beyond these
// leaves the API response, so a platform rule could never reach the screen.
export interface BrandTableRow {
  key: string
  name: string
  kind: string
  points: number | null
  badge: ScoringBadge
  editable: boolean
}

export function toRow(rule: BrandScoringRule): BrandTableRow {
  return {
    key: rule.factTypeKey,
    name: rule.name,
    kind: rule.kind,
    points: rule.points,
    badge: rule.customized ? "customized" : rule.points === null ? "unset" : "suggested",
    editable: !READ_ONLY_KINDS.has(rule.kind),
  }
}

export function brandTableRows(rules: BrandScoringRule[]): BrandTableRow[] {
  return rules.filter((rule) => !HIDDEN_KINDS.has(rule.kind)).map(toRow)
}

// The row the PUT answered takes the place of the old one.
export function replaceRow(rows: BrandTableRow[], updated: BrandScoringRule): BrandTableRow[] {
  const row = toRow(updated)
  return rows.map((current) => (current.key === row.key ? row : current))
}

// The gamification keeps points in a Java int.
const MAX_POINTS = 2_147_483_647

// What the Member typed, as Pontos da Marca: a whole number from 0. Anything
// else is refused before the request.
export function parsePoints(input: string): number | null {
  const text = input.trim()
  if (!/^\d+$/.test(text)) return null
  const points = Number(text)
  return points <= MAX_POINTS ? points : null
}

const ERROR_KEY = {
  invalid_points: "settings.scoring.error.invalidPoints",
  fact_type_not_found: "settings.scoring.error.notFound",
  fact_type_campaign_only: "settings.scoring.error.notInTable",
  fact_type_platform_only: "settings.scoring.error.notInTable",
  fact_type_custom_delivery: "settings.scoring.error.notInTable",
} as const

export type ScoringErrorKey = (typeof ERROR_KEY)[keyof typeof ERROR_KEY]

export function scoringErrorKey(code: string): ScoringErrorKey | null {
  return Object.hasOwn(ERROR_KEY, code) ? ERROR_KEY[code as keyof typeof ERROR_KEY] : null
}
