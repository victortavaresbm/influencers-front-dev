// The wizard's Pontuação step: which Tipos de fato score in the Campaign and
// the Regra of each. Mirrors the gamification service's
// CampaignScoringRuleService; the server validates and decides. Pure, for
// `node --test`.
import type { BrandScoringRule } from "../api/scoring"

// "unidade": 1 story = 3. "fatia": 2 every 5 stories.
export type ScoringRuleMode = "unidade" | "fatia"

export interface CampaignScoringRule {
  factTypeKey: string
  mode: ScoringRuleMode
  points: number
  // Block size, only with "fatia".
  every?: number
}

// Publication metrics score only inside a Campaign, so the Marca's table
// (GET /marca/scoring-rules) leaves them out. Their keys are fixed by the
// catalog seed (gamification V10__fact_types.sql) and score by block only.
export const PUBLICATION_METRICS: { factTypeKey: string; name: string }[] = [
  { factTypeKey: "post_metric_reach", name: "Métrica de publicação: alcance" },
  { factTypeKey: "post_metric_views", name: "Métrica de publicação: visualizações" },
  { factTypeKey: "post_metric_likes", name: "Métrica de publicação: curtidas" },
  { factTypeKey: "post_metric_comments", name: "Métrica de publicação: comentários" },
  { factTypeKey: "post_metric_shares", name: "Métrica de publicação: compartilhamentos" },
  { factTypeKey: "post_metric_saves", name: "Métrica de publicação: salvamentos" },
]

// Kinds a Campaign never scores: the Indicação gives only Pontos da Plataforma.
// Kind of the Entregas personalizadas in the Marca's table.
export const CUSTOM_DELIVERY_KIND = "custom_delivery"

const HIDDEN_KINDS = new Set(["referral", "post_metric"])

export interface ScoringStepRow {
  key: string
  name: string
  // Only "fatia" is offered (publication metrics).
  perBlockOnly: boolean
  // Entrega personalizada: a Creator confirms each Entrega once (D5), so a
  // block bigger than 1 never closes. The server answers 422
  // custom_delivery_every_one_only; the step locks the size at 1.
  everyOneOnly: boolean
  // The Campaign's own Regra; undefined = inherits the Marca's.
  rule?: CampaignScoringRule
  // The Marca's points at the time of the GET; null = no value.
  brandPoints: number | null
}

// Every Tipo de fato the Member may score in this Campaign: the Marca's table,
// then the publication metrics. A saved Regra of a Tipo de fato the table no
// longer lists still shows, so a save never drops it silently.
export function scoringRows(table: BrandScoringRule[], rules: CampaignScoringRule[] | undefined): ScoringStepRow[] {
  const byKey = new Map((rules ?? []).map((rule) => [rule.factTypeKey, rule]))
  const rows: ScoringStepRow[] = table
    .filter((item) => !HIDDEN_KINDS.has(item.kind))
    .map((item) => ({ key: item.factTypeKey, name: item.name, perBlockOnly: false, everyOneOnly: item.kind === CUSTOM_DELIVERY_KIND, rule: byKey.get(item.factTypeKey), brandPoints: item.points }))
  for (const metric of PUBLICATION_METRICS) {
    rows.push({ key: metric.factTypeKey, name: metric.name, perBlockOnly: true, everyOneOnly: false, rule: byKey.get(metric.factTypeKey), brandPoints: null })
  }
  const listed = new Set(rows.map((row) => row.key))
  for (const rule of rules ?? []) {
    if (!listed.has(rule.factTypeKey)) rows.push({ key: rule.factTypeKey, name: rule.factTypeKey, perBlockOnly: false, everyOneOnly: false, rule, brandPoints: null })
  }
  return rows
}

export function modeOptions(row: Pick<ScoringStepRow, "perBlockOnly">): ScoringRuleMode[] {
  return row.perBlockOnly ? ["fatia"] : ["unidade", "fatia"]
}

// How the row reads: "3 por unidade", "2 a cada 5", "1 · herdado da Marca".
export function ruleText(row: ScoringStepRow): string {
  if (row.rule) {
    return row.rule.mode === "fatia" ? `${row.rule.points} a cada ${row.rule.every ?? "?"}` : `${row.rule.points} por unidade`
  }
  if (row.perBlockOnly) return "Não pontua nesta Campanha"
  return row.brandPoints === null ? "Sem valor · herdado da Marca" : `${row.brandPoints} · herdado da Marca`
}

// A Regra with the defaults of its mode: per unit starts from the Marca's
// value, per block from 1 every 1.
export function newRule(row: ScoringStepRow, mode: ScoringRuleMode = modeOptions(row)[0]): CampaignScoringRule {
  const points = row.brandPoints ?? 1
  return mode === "fatia" ? { factTypeKey: row.key, mode, points, every: 1 } : { factTypeKey: row.key, mode, points }
}

// Replaces (or with undefined removes) the Regra of one Tipo de fato.
export function setRule(rules: CampaignScoringRule[] | undefined, key: string, rule: CampaignScoringRule | undefined): CampaignScoringRule[] {
  const rest = (rules ?? []).filter((item) => item.factTypeKey !== key)
  return rule ? [...rest, rule] : rest
}

// An old Campaign may hold a Regra "a cada N" (N > 1) on an Entrega
// personalizada. It still opens and saves unchanged; the step asks to fix it.
export function everyOneViolation(row: Pick<ScoringStepRow, "everyOneOnly" | "rule">): boolean {
  const rule = row.rule
  return Boolean(row.everyOneOnly && rule && rule.mode === "fatia" && rule.every !== 1)
}

// What the server answers 422 for, caught before the save.
export function ruleValid(rule: CampaignScoringRule) {
  const whole = (value: number | undefined) => typeof value === "number" && Number.isInteger(value) && value >= 0
  if (!whole(rule.points)) return false
  return rule.mode === "unidade" || (whole(rule.every) && (rule.every ?? 0) > 0)
}

const SCORING_ERRORS: Record<string, string> = {
  invalid_scoring_rule: "Revise a pontuação: cada Regra precisa de pontos (0 ou mais) e, por fatia, de um tamanho maior que 0.",
  fact_type_not_found: "Um Tipo de fato da pontuação não existe mais nesta Marca. Recarregue a página.",
  fact_type_platform_only: "A Indicação só dá Pontos da Plataforma e não entra na pontuação da Campanha.",
  fact_type_per_block_only: "Métrica de publicação só pontua por fatia.",
  custom_delivery_every_one_only: "Entrega personalizada só pontua por unidade ou a cada 1. Ajuste a fatia para 1 ou remova a Regra.",
}

export function scoringErrorText(code: string | undefined): string | null {
  return (code && SCORING_ERRORS[code]) || null
}
