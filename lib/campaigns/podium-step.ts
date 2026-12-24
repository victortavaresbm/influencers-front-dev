// The wizard's Pódio step: how many positions the Campaign awards and the
// Prêmios of each. Mirrors the gamification service's CampaignValidator; the
// server validates and decides. Pure, for `node --test`.
import type { WizardDraft } from "../stores/campaigns"

// "dinheiro": reais in the wizard, cents on the API.
export type PrizeKind = "dinheiro" | "fisico" | "digital"

export interface PodiumPrize {
  kind: PrizeKind
  // Only "dinheiro", in reais.
  amount?: number
  // Only "fisico" and "digital".
  description?: string
}

export interface PodiumPosition {
  position: number
  prizes: PodiumPrize[]
}

export const MAX_POSITIONS = 10
export const MAX_PRIZES = 5
export const MAX_DESCRIPTION = 200

export const PRIZE_KINDS: { id: PrizeKind; label: string }[] = [
  { id: "dinheiro", label: "Dinheiro" },
  { id: "fisico", label: "Prêmio físico" },
  { id: "digital", label: "Benefício digital" },
]

export function blankPrize(kind: PrizeKind = "dinheiro"): PodiumPrize {
  return { kind }
}

// The podium with `count` positions: extra ones are cut from the end, new
// ones start with one empty Prêmio.
export function resizePodium(podium: PodiumPosition[] | undefined, count: number): PodiumPosition[] {
  const size = Math.min(Math.max(Math.trunc(count) || 0, 0), MAX_POSITIONS)
  return Array.from({ length: size }, (_, index) => podium?.[index] ?? { position: index + 1, prizes: [blankPrize()] })
}

function withPosition(podium: PodiumPosition[] | undefined, position: number, change: (prizes: PodiumPrize[]) => PodiumPrize[]) {
  return (podium ?? []).map((item) => (item.position === position ? { ...item, prizes: change(item.prizes) } : item))
}

export function addPrize(podium: PodiumPosition[] | undefined, position: number): PodiumPosition[] {
  return withPosition(podium, position, (prizes) => (prizes.length >= MAX_PRIZES ? prizes : [...prizes, blankPrize()]))
}

// A position keeps at least one Prêmio: the server refuses an empty one.
export function removePrize(podium: PodiumPosition[] | undefined, position: number, index: number): PodiumPosition[] {
  return withPosition(podium, position, (prizes) => (prizes.length <= 1 ? prizes : prizes.filter((_, at) => at !== index)))
}

// Changing the kind drops the value of the other kinds.
export function setPrize(podium: PodiumPosition[] | undefined, position: number, index: number, prize: PodiumPrize): PodiumPosition[] {
  return withPosition(podium, position, (prizes) => prizes.map((item, at) => (at === index ? prize : item)))
}

export function changeKind(prize: PodiumPrize, kind: PrizeKind): PodiumPrize {
  return prize.kind === kind ? prize : blankPrize(kind)
}

// What the server answers 422 for, caught before the save.
export function prizeValid(prize: PodiumPrize): boolean {
  if (prize.kind === "dinheiro") return typeof prize.amount === "number" && Number.isFinite(prize.amount) && Math.round(prize.amount * 100) > 0
  const text = (prize.description ?? "").trim()
  return text.length > 0 && text.length <= MAX_DESCRIPTION
}

export function podiumValid(podium: PodiumPosition[] | undefined): boolean {
  return (podium ?? []).every((item) => item.prizes.length > 0 && item.prizes.length <= MAX_PRIZES && item.prizes.every(prizeValid))
}

// The Pódio closes with the Ranking on the end date: without one the Campaign
// cannot be published (nor lose the date once published).
export function podiumNeedsEndDate(draft: Pick<WizardDraft, "podium" | "endDate" | "endDateNotApplicable">): boolean {
  return Boolean(draft.podium?.length) && (!draft.endDate || draft.endDateNotApplicable === true)
}

const PODIUM_ERRORS: Record<string, string> = {
  podium: "Revise o Pódio: dinheiro precisa de valor maior que 0, prêmio físico e benefício digital precisam de descrição, e cada posição de ao menos um Prêmio.",
  endDate: "Com Pódio, a Campanha precisa de data de fim: o Ranking fecha nela. Defina a data para continuar.",
}

export function podiumErrorText(field: string | undefined): string | null {
  return (field && PODIUM_ERRORS[field]) || null
}

// Skipping leaves the Pódio as it is, and an incomplete one would fail the next
// save with 422. Dropping it would silently erase a saved Pódio, so the skip is
// refused with the way out instead (null = free to skip).
export function podiumSkipBlock(podium: PodiumPosition[] | undefined): string | null {
  return podiumValid(podium) ? null : "O Pódio está incompleto. Complete os Prêmios ou escolha \"Sem Pódio\" antes de pular."
}

// One line per Prêmio, for the review: "R$ 1.500,50", "Kit de produtos".
export function prizeText(prize: PodiumPrize): string {
  if (prize.kind === "dinheiro") return (prize.amount ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
  const label = prize.kind === "fisico" ? "Prêmio físico" : "Benefício digital"
  return `${label}: ${prize.description ?? ""}`
}
