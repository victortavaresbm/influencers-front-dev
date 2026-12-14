// The Marca's scoring table as the gamification service answers it
// (scoring/dto/BrandScoringRuleView.java). Pure, so it runs under
// `node --test` without Next. The marca class carries X-Marca-Id: the service
// only ever answers the active Marca's table.
import type { HttpMethod } from "./client"

// One Tipo de fato and its Pontos da Marca per fact. points null: neither a
// suggested value nor the Marca's own. customized false: the suggested value
// applies, and follows the Platform when the Admin changes it.
export interface BrandScoringRule {
  factTypeKey: string
  name: string
  kind: string
  points: number | null
  suggestedPoints: number | null
  customized: boolean
}

export const MARCA_SCORING_RULES = "/v1/gamification/marca/scoring-rules"

type Request = <T>(method: HttpMethod, path: string, body?: unknown) => Promise<T>

export function listBrandScoringRules(request: Request) {
  return request<BrandScoringRule[]>("GET", MARCA_SCORING_RULES)
}

// Applies to new facts only; points already given do not change. 0 turns the
// Tipo de fato off.
export function updateBrandScoringRule(request: Request, factTypeKey: string, points: number) {
  return request<BrandScoringRule>("PUT", `${MARCA_SCORING_RULES}/${encodeURIComponent(factTypeKey)}`, { points })
}
