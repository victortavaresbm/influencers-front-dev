// Number formatting shared by the screens. A number with no source (no
// backend yet, or no value) shows as MISSING; zero is a real value and keeps
// its digits, since "0" would claim that nothing was sold or spent.
export const MISSING = "—"

type MaybeNumber = number | null | undefined

function present(value: MaybeNumber): value is number {
  return typeof value === "number" && !Number.isNaN(value)
}

// 1.2M, 13k, 950.
export function formatShort(value: MaybeNumber) {
  if (!present(value)) return MISSING
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`
  if (value >= 1_000) return `${(value / 1_000).toFixed(0)}k`
  return value.toString()
}

// 12.500
export function formatInteger(value: MaybeNumber) {
  if (!present(value)) return MISSING
  return value.toLocaleString("pt-BR")
}

// 12,5 mil
export function formatCompactPt(value: MaybeNumber) {
  if (!present(value)) return MISSING
  return new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 }).format(value)
}

// R$ 12.500 (digits = 0) or R$ 12.500,00 (digits = 2).
export function formatBrl(value: MaybeNumber, digits = 0) {
  if (!present(value)) return MISSING
  const fraction = digits === 0 ? { maximumFractionDigits: 0 } : { minimumFractionDigits: digits, maximumFractionDigits: digits }
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", ...fraction }).format(value)
}

// R$ 13k
export function formatBrlK(value: MaybeNumber) {
  if (!present(value)) return MISSING
  return `R$\u00A0${(value / 1000).toFixed(0)}k`
}

// 1,2 mi, 13k, 950.
export function formatAudience(value: MaybeNumber) {
  if (!present(value)) return MISSING
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi`
  }
  if (value >= 1_000) return `${Math.round(value / 1_000)}k`
  return value.toLocaleString("pt-BR")
}

// 42%
export function formatPercent(value: MaybeNumber) {
  if (!present(value)) return MISSING
  return `${value}%`
}
