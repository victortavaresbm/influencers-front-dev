// How many posts of a format: exactly, from/to, or free. Pure, for `node --test`.
import type { FormatQuantity } from "../mock-data/campaigns"

export interface QuantityRange {
  min?: number
  max?: number
}

const positive = (value: number | null | undefined) => (typeof value === "number" && value > 0 ? Math.floor(value) : undefined)

// quantity alone is the older form: exactly that many.
export function quantityRange(item: Pick<FormatQuantity, "quantity" | "minQuantity" | "maxQuantity">): QuantityRange {
  const min = positive(item.minQuantity)
  const max = positive(item.maxQuantity)
  if (min !== undefined || max !== undefined) return { min, max }
  const exact = positive(item.quantity)
  return { min: exact, max: exact }
}

export const isFree = ({ min, max }: QuantityRange) => min === undefined && max === undefined
export const isInverted = ({ min, max }: QuantityRange) => min !== undefined && max !== undefined && min > max

export function quantityText({ min, max }: QuantityRange) {
  if (min === undefined && max === undefined) return "livre"
  if (min === undefined) return `até ${max}`
  if (max === undefined) return `a partir de ${min}`
  return min === max ? String(min) : `${min} a ${max}`
}

// What one Creator posts: a free format may be a single post.
export function postsPerCreator(items: FormatQuantity[] | undefined): { min: number; max: number } {
  const total = (items ?? []).map(quantityRange).reduce<{ min: number; max: number }>(
    (sum, { min, max }) => ({ min: sum.min + (min ?? 1), max: sum.max + (max ?? min ?? 1) }),
    { min: 0, max: 0 }
  )
  return { min: Math.max(1, total.min), max: Math.max(1, total.max) }
}
