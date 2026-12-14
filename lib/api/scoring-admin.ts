// The Platform Admin's view of the scoring catalog: the Tipos de fato, the
// Regra da Plataforma, the Regra sugerida to the Marcas and the Integrações
// exclusivas (gamification FactTypeAdminController). Pure, so it runs under
// `node --test` without Next.
//
// The Regra da Plataforma lives only here: nothing in this file is shared
// with the Marca's screens (lib/api/scoring.ts), which never see
// platformPoints.
import { ApiError, apiFetch, type ApiContext } from "./client"

// A Tipo de fato as the Admin sees it. Points are integers; null = not
// configured. marcaId set = an Integração exclusiva of that Marca.
export interface AdminFactType {
  key: string
  name: string
  kind: string
  scoresPlatform: boolean
  platformPoints: number | null
  suggestedPoints: number | null
  perBlockOnly: boolean
  campaignOnly: boolean
  // Gives only Pontos da Plataforma (Indicação): no Regra sugerida.
  platformOnly: boolean
  marcaId: string | null
}

export interface FactTypeRules {
  platformPoints?: number | null
  suggestedPoints?: number | null
}

export interface ExclusiveIntegrationInput {
  marcaId: string
  name: string
  suggestedPoints?: number | null
}

export const ADMIN_FACT_TYPES = "/v1/gamification/admin/fact-types"

// The admin class is global: it never sends X-Marca-Id.
function global(ctx: ApiContext): ApiContext {
  return { ...ctx, marcaId: null }
}

// The PUT replaces both values, an absent one becomes null. A value the Tipo
// de fato cannot take is left out, so the service never answers
// fact_type_not_platform or fact_type_platform_only for a field the panel
// disabled.
export function buildUpdate(factType: Pick<AdminFactType, "scoresPlatform" | "platformOnly">, rules: FactTypeRules): FactTypeRules {
  const body: FactTypeRules = {}
  if (factType.scoresPlatform && rules.platformPoints != null) body.platformPoints = rules.platformPoints
  if (!factType.platformOnly && rules.suggestedPoints != null) body.suggestedPoints = rules.suggestedPoints
  return body
}

export function exclusiveIntegrationBody(input: ExclusiveIntegrationInput): ExclusiveIntegrationInput {
  const body: ExclusiveIntegrationInput = { marcaId: input.marcaId, name: input.name.trim() }
  if (input.suggestedPoints != null) body.suggestedPoints = input.suggestedPoints
  return body
}

// "" = not configured; otherwise a whole number of points, 0 or more.
export function parsePoints(text: string): number | null | undefined {
  const value = text.trim()
  if (value === "") return null
  if (!/^\d+$/.test(value)) return undefined
  return Number(value)
}

type Fetch = typeof fetch

export const scoringAdminApi = {
  listFactTypes: (ctx: ApiContext, f: Fetch = fetch) => apiFetch<AdminFactType[]>(global(ctx), "GET", ADMIN_FACT_TYPES, undefined, f),
  updateFactType: (ctx: ApiContext, factType: AdminFactType, rules: FactTypeRules, f: Fetch = fetch) =>
    apiFetch<AdminFactType>(global(ctx), "PUT", `${ADMIN_FACT_TYPES}/${encodeURIComponent(factType.key)}`, buildUpdate(factType, rules), f),
  createExclusiveIntegration: (ctx: ApiContext, input: ExclusiveIntegrationInput, f: Fetch = fetch) =>
    apiFetch<AdminFactType>(global(ctx), "POST", ADMIN_FACT_TYPES, exclusiveIntegrationBody(input), f),
}

export const SCORING_ADMIN_ERRORS: Record<string, string> = {
  invalid_points: "Os pontos devem ser um número inteiro, zero ou maior.",
  fact_type_not_platform: "Esse Tipo de fato não dá Pontos da Plataforma.",
  fact_type_platform_only: "A Indicação dá só Pontos da Plataforma: não tem Regra sugerida.",
  fact_type_not_found: "Esse Tipo de fato não está no catálogo. Recarregue a lista.",
  invalid_fact_type: "Escolha a Marca e dê um nome à Integração exclusiva.",
}

export function scoringAdminErrorMessage(err: unknown): string | undefined {
  return err instanceof ApiError ? SCORING_ADMIN_ERRORS[err.code] : undefined
}
